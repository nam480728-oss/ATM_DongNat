"""Bước 2: cho CLIP ViT-L/14 xem từng box và từng ảnh, lưu đặc trưng (_tam/clip.npz) để soát nhãn và tìm ảnh trùng."""
import clip
import torch
from PIL import Image
from torch.utils.data import DataLoader, Dataset

from chung import *

R = doc_jsonl(TAM / "b1.jsonl")
MO_TA = {  # nhóm nhỏ -> câu mô tả
    "pet": ["a clear plastic water bottle", "a plastic soda bottle", "a crushed plastic water bottle", "an empty PET drink bottle",
            "a plastic bottle of tea or juice drink", "a plastic bottle of mineral water", "several plastic drink bottles"],
    "lon": ["an aluminum soda can", "an aluminum beer can", "a crushed aluminum drink can", "an energy drink can",
            "a slim beverage can", "the bottom of a soda can", "several beverage cans"],
    "chai_khac": ["a plastic milk jug", "a shampoo bottle", "a laundry detergent bottle", "a cleaning spray bottle", "a cooking oil bottle",
                  "a lotion bottle with pump", "a medicine bottle", "a ketchup squeeze bottle", "a plastic canister", "a plastic jar", "a baby bottle",
                  "a reusable sports water bottle", "a metal thermos flask"],
    "hop_kl": ["a food tin can", "a can of soup", "a can of beans", "a paint can", "an aerosol spray can", "a sardine tin", "a metal box",
               "an empty rusty tin can", "a deodorant spray", "a tuna can", "a condensed milk tin"],
    "thuy_tinh": ["a glass bottle", "a glass beer bottle", "a wine bottle", "a glass jar", "a liquor bottle", "a perfume bottle"],
    "ly_hop": ["a plastic cup", "a paper cup", "a plastic food container", "a yogurt cup", "a milk carton", "a cardboard box", "a styrofoam box", "a plastic lid"],
    "khac": ["a plastic bag", "a snack wrapper", "crumpled paper", "a battery", "a shoe", "clothes", "food", "an electronic device", "a book",
             "a person", "a hand", "a toy", "a metal object", "a bottle cap", "garbage", "kitchen utensils", "an empty background"],
}


class Box(Dataset):
    def __init__(s, pre): s.pre = pre

    def __len__(s): return len(R)

    def __getitem__(s, i):
        im = Image.open(R[i]["file"]).convert("RGB"); W, H = im.size; out = [s.pre(im.resize((224, 224)))]
        for b in R[i]["box"]:
            x0, y0, x1, y1 = b["b"][0] * W, b["b"][1] * H, b["b"][2] * W, b["b"][3] * H
            c = max(x1 - x0, y1 - y0) * 1.1; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            # cắt đúng box (nới 5%), đệm xám thành hình vuông để không lẫn vật bên cạnh
            p = .05 * c; q = im.crop((int(max(0, x0 - p)), int(max(0, y0 - p)), int(min(W, x1 + p)) + 1, int(min(H, y1 + p)) + 1))
            n = Image.new("RGB", (max(q.size),) * 2, (124, 116, 104)); n.paste(q, ((n.size[0] - q.size[0]) // 2, (n.size[1] - q.size[1]) // 2))
            out.append(s.pre(n))
        return torch.stack(out)


if __name__ == "__main__":
    m, pre = clip.load("ViT-L/14", device="cuda", download_root=str(TOOLS / "clip"))
    ten = [(k, t) for k, v in MO_TA.items() for t in v]
    with torch.no_grad():
        T = m.encode_text(clip.tokenize(["a photo of " + t for _, t in ten]).cuda()).float(); T /= T.norm(dim=1, keepdim=True)
    A, B = [], []
    with torch.no_grad(), torch.autocast("cuda"):
        for k, x in enumerate(DataLoader(Box(pre), batch_size=None, num_workers=4)):
            f = torch.cat([m.encode_image(y.cuda()).float() for y in x.split(128)]); f /= f.norm(dim=1, keepdim=True); f = f.cpu().numpy().astype(np.float16)
            A.append(f[0]); B.append(f[1:])
            if k % 2000 == 0: print(k, flush=True)
    np.savez(TAM / "clip.npz", anh=np.stack(A), box=np.concatenate(B), chu=T.cpu().numpy(), nhom=np.array([k for k, _ in ten]), cau=np.array([t for _, t in ten]))
    print("xong", len(A), sum(map(len, B)))

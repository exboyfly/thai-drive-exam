"""
แปลงไฟล์ all_questions.json จากโปรเจกต์ thai-drive-exam-scraper เป็น data/questions.json ของเว็บ

    python tools/build_data.py ../thai-drive-exam-scraper/output/all_questions.json

- รูปที่สร้างใหม่ให้วางไว้ใน img/ โดยใช้ชื่อไฟล์ตามคอลัมน์ "imageFile" (ดู img/README.md)
  แล้วรันสคริปต์นี้ซ้ำ ข้อที่มีรูปครบจะถูกนับว่า "พร้อม"
- คำอธิบายเฉลยใส่ได้ใน data/explanations.json  { "<id>": "คำอธิบาย" }
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMG_DIR = ROOT / "img"
OUT = ROOT / "data" / "questions.json"
EXPLAIN = ROOT / "data" / "explanations.json"

CATEGORIES = [
    ("sign", "ป้ายจราจร", "ป้ายจราจร"),
    ("law", "กฎหมายจราจร", "กฎหมายจราจร"),
    ("maintain", "การบำรุงรักษารถ", "บำรุงรักษา"),
    ("drive", "การขับขี่อย่างปลอดภัย", "ขับขี่อย่างปลอดภัย"),
    ("hazard", "การคาดการณ์อุบัติเหตุ", "คาดการณ์อุบัติเหตุ"),
]

# options that point at other options must keep their order
NO_SHUFFLE = re.compile(r"ถูกทุกข้อ|ทุกข้อ|ไม่มีข้อใด|ข้อ\s*[กขคง]\b|ทั้ง\s*[กขคง]\s*และ")


def image_file(url: str | None) -> str | None:
    if not url:
        return None
    path = url.split("?")[0].rstrip("/").split("/")
    stem = path[-1].rsplit(".", 1)[0]
    return f"{path[-2]}_{stem}.webp"


def resolve(name: str | None) -> str | None:
    """Use the real file in img/ if one exists with another extension (png, jpg, svg ...)."""
    if not name:
        return None
    stem = name.rsplit(".", 1)[0]
    for ext in ("webp", "png", "jpg", "jpeg", "svg"):
        if (IMG_DIR / f"{stem}.{ext}").exists():
            return f"{stem}.{ext}"
    return name


def ready(name: str | None) -> bool:
    if not name:
        return True
    stem = name.rsplit(".", 1)[0]
    return any((IMG_DIR / f"{stem}.{ext}").exists() for ext in ("webp", "png", "jpg", "jpeg", "svg"))


def main(src: Path) -> None:
    pages = json.loads(src.read_text(encoding="utf-8"))
    explanations = json.loads(EXPLAIN.read_text(encoding="utf-8")) if EXPLAIN.exists() else {}
    cats, questions = [], []
    for key, name, needle in CATEGORIES:
        page = next((p for p in pages if needle in p["title"]), None)
        if not page:
            print(f"ไม่พบหมวด {name}")
            continue
        cats.append({"key": key, "name": name})
        for q in page["questions"]:
            qid = f"{key}-{q['number']:03d}"
            opts = [{"t": o["text"], "img": resolve(image_file(o["image"]))} for o in q["options"]]
            ans = next(i for i, o in enumerate(q["options"]) if o["correct"])
            imgs = [resolve(image_file(q["image"]))] + [o["img"] for o in opts]
            questions.append({
                "id": qid,
                "cat": key,
                "n": q["number"],
                "q": q["text"],
                "img": imgs[0],
                "opts": opts,
                "ans": ans,
                "explain": explanations.get(qid, ""),
                "needsImg": any(imgs),
                "ready": all(ready(x) for x in imgs),
                "fixed": bool(NO_SHUFFLE.search(" ".join(o["t"] for o in opts))),
            })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"categories": cats, "questions": questions}, ensure_ascii=False,
                              separators=(",", ":")), encoding="utf-8")
    n_ready = sum(q["ready"] for q in questions)
    print(f"{len(questions)} ข้อ, พร้อมใช้ {n_ready} ข้อ, รอรูป {len(questions) - n_ready} ข้อ -> {OUT}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python tools/build_data.py <path/to/all_questions.json>")
    main(Path(sys.argv[1]))

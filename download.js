const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const OUT = "images";
const CONCURRENCY = 3; // 동시에 받는 개수 (서버 부담 줄이려고 낮게)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function downloadOne(art) {
  const file = path.join(OUT, art.id + ".webp");
  if (fs.existsSync(file)) return false; // 이미 있으면 건너뜀

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(art.url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const buf = Buffer.from(await res.arrayBuffer());

      await sharp(buf)
        .resize(300)            // 가로 300px
        .webp({ quality: 80 })  // WebP 변환
        .toFile(file);
      return true;              // 새로 받음
    } catch (e) {
      if (attempt === 3) {
        console.log("실패:", art.name, e.message);
        return false;
      }
      await sleep(1000 * attempt);
    }
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  console.log("카드 목록 받는 중...");
  const res = await fetch("https://db.ygoprodeck.com/api/v7/cardinfo.php");
  const json = await res.json();
  const cards = json.data;

  // 카드마다 일러(원본+세컨)를 전부 펼침. 이름은 원본 카드 것으로 통일
  const arts = [];
  for (const c of cards) {
    const baseId = c.card_images[0].id; // 원본 일러 id
    for (const img of c.card_images) {
      arts.push({
        id: img.id,
        name: c.name,
        base: baseId,
        url: img.image_url_cropped,
      });
    }
  }

  // 검색용 가벼운 목록 저장
  const slim = arts.map((a) => ({ id: a.id, name: a.name, base: a.base }));
  fs.writeFileSync("cards.json", JSON.stringify(slim));
  console.log("cards.json 저장 완료:", slim.length + "장");

  // 이미지 다운로드 (CONCURRENCY개씩 병렬)
  let index = 0;
  let done = 0;

  async function worker() {
    while (index < arts.length) {
      const art = arts[index++];
      const downloaded = await downloadOne(art);
      if (downloaded) await sleep(50); // 새로 받았을 때만 쉬기
      done++;
      if (done % 200 === 0) console.log(done + " / " + arts.length);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log("끝!");
}

main();
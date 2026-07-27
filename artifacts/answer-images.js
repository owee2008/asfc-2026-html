/*
  可部署成果物：与同目录 index-pro.html 一起发布，保留相对引用路径。
  答案补充图片统一配置：键为题库中的稳定题号，值为该题答案区展示的图片列表。
  例如同一知识点有两张图时，按讲解顺序写入同一数组；页面会在答案和解析之后依次展示。
  后续只需追加题号或图片对象，不要把答案图片混入 QUESTION_BANK 的题干 images 字段。
*/
const FLIGHT_CONTROL_SURFACES_IMAGE = Object.freeze({
  knowledgePoint: "方向舵、襟翼、副翼、升降舵",
  url: "https://bee-reg-ab.imagency.cn/p/997515c7fd83190ef6f9fb2e9ee6931c.jpeg",
  alt: "飞机方向舵、襟翼、副翼和升降舵的位置图例",
  caption: "方向舵控制偏航，襟翼增加升力和阻力，副翼控制滚转，升降舵控制俯仰"
});

const SPOILER_IMAGE = Object.freeze({
  knowledgePoint: "扰流片",
  url: "https://bee-reg-ab.imagency.cn/p/f1878e2133639982ef91abcf92bf37d0.png",
  alt: "飞机机翼扰流片位置和展开状态图例",
  caption: "扰流片展开后破坏机翼上表面气流，用于减小升力并增加阻力"
});

window.ANSWER_IMAGES = {
  "155-64": [
    {
      knowledgePoint: "整流片",
      url: "https://bee-reg-ab.imagency.cn/p/d5474656a1534dc842eaef7027bbefbe.png",
      alt: "飞机机翼、发动机和起落架整流片位置及气流作用示意图",
      caption: "整流片让局部气流更平顺，从而减小阻力和噪声"
    }
  ],
  "155-108": [
    {
      knowledgePoint: "涡流器",
      url: "https://bee-reg-ab.imagency.cn/p/87a71abb2540ac1843ddf683363cd692.png",
      alt: "飞机发动机燃烧室涡流器、旋流空气和中心回流区示意图",
      caption: "涡流器在燃烧室入口组织旋流并形成中心回流区"
    },
    {
      knowledgePoint: "涡流器",
      url: "https://bee-reg-ab.imagency.cn/p/8de984410f87e6ad5f804a9566dc04ca.png",
      alt: "燃烧室内涡流器、燃油喷嘴、旋流空气和稳定火焰剖面图",
      caption: "旋流促进空气与燃油混合，并帮助火焰稳定燃烧"
    }
  ],
  "155-6": [
    SPOILER_IMAGE
  ]
};

/*
  同一张操纵面总图复用于直接考查方向舵、襟翼、副翼或升降舵的题目。
  数据示例：答完 61-1“副翼的英文是”或 155-72“升降舵主要用于”后，
  页面都会展示这张总图；只需维护上方一个 URL，避免多个题号的图址发生漂移。
*/
[
  "61-1", "61-6", "61-7", "61-9", "61-11", "61-12", "61-14", "61-16",
  "61-27", "61-32", "61-33", "61-38", "61-40", "61-46", "61-48", "61-51",
  "61-52", "61-59", "155-15", "155-20", "155-72", "155-87", "155-140",
  "155-155", "77-58", "77-60", "77-65", "77-67", "77-75"
].forEach((questionId) => {
  window.ANSWER_IMAGES[questionId] = [FLIGHT_CONTROL_SURFACES_IMAGE];
});

/*
  将指定题号的图片安全追加到答案容器中。
  例如 155-108 有两张图时生成两个 figure；某张图床图片加载失败时只隐藏该图，不影响答案文字。
*/
window.appendAnswerImages = function appendAnswerImages(container, question) {
  const images = window.ANSWER_IMAGES[question.id] || [];
  if (images.length === 0) return;

  const gallery = document.createElement("div");
  gallery.className = "answer-images";
  gallery.setAttribute("aria-label", `${question.id} 答案补充图片`);

  images.forEach((item, index) => {
    const figure = document.createElement("figure");
    figure.className = "answer-image";
    const image = document.createElement("img");
    image.src = item.url;
    image.alt = item.alt || `${item.knowledgePoint || question.id}答案补充图${index + 1}`;
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => { figure.hidden = true; });
    figure.appendChild(image);

    if (item.caption) {
      const caption = document.createElement("figcaption");
      caption.textContent = item.caption;
      figure.appendChild(caption);
    }
    gallery.appendChild(figure);
  });

  container.appendChild(gallery);
};

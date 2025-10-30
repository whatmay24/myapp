// server.js
import express from "express";
import fetch from "node-fetch";
import path from "path";
import { fileURLToPath } from "url";
import PDFDocument from "pdfkit";
import PptxGenJS from "pptxgenjs";
import axios from "axios";
import fs from "fs";

const app = express();
app.use(express.json());

// 静态托管前端
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, "public")));

// ⚠️ 替换为你的 Dify API Key
const DIFY_API_KEY = "app-OWJRNchPe8h3ZccLXZ5tZ7hY";

// 内存存储最近一次分析结果
let lastAnalysisResult = {
  text: "",
  conclusions: [["要点", "结论"]],
  image: ""
};

// ========== 调用 Dify API ==========
app.post("/api/trigger-agent-analysis", async (req, res) => {
  try {
    const response = await fetch("https://api.dify.ai/v1/chat-messages", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${DIFY_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        inputs: req.body.inputs,
        response_mode: "blocking",
        user: "frontend-user"
      })
    });

    const data = await response.json();

    // 保存结果（假设 Dify 返回有 extra 字段）
    lastAnalysisResult = {
      text: data.answer || "暂无分析结果",
      conclusions: (data.extra && data.extra.conclusions) || [
        ["要点", "结论"],
        ["示例", "没有返回表格"]
      ],
      image: (data.extra && data.extra.image) || ""
    };

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: "调用 Dify API 失败", detail: err.message });
  }
});

// ========== 导出 PDF ==========
app.get("/api/export", async (req, res) => {
  const format = req.query.format || "pdf";

  if (format === "pdf") {
    res.setHeader("Content-Disposition", "attachment; filename=report.pdf");
    res.setHeader("Content-Type", "application/pdf");

    const doc = new PDFDocument({ margin: 50 });
    doc.pipe(res);

    // 标题
    doc.fontSize(22).fillColor("blue").text("市场进入策略分析报告", { align: "center" });
    doc.moveDown();

    // 分析文字
    doc.fontSize(12).fillColor("black").text("以下为 Dify 智能体生成的分析结果：");
    doc.moveDown();
    doc.font("Times-Roman").fontSize(14).fillColor("green").text(lastAnalysisResult.text);

    doc.moveDown().fillColor("black").fontSize(12).text("主要结论表格：");
    let y = doc.y + 10;
    lastAnalysisResult.conclusions.forEach((row) => {
      let x = 50;
      row.forEach((cell) => {
        doc.rect(x, y, 200, 20).stroke();
        doc.text(cell, x + 5, y + 5);
        x += 200;
      });
      y += 20;
    });

    // 插入图片（如果有）
    if (lastAnalysisResult.image) {
      try {
        const imgRes = await axios.get(lastAnalysisResult.image, { responseType: "arraybuffer" });
        const imgBuffer = Buffer.from(imgRes.data, "binary");
        doc.addPage().image(imgBuffer, { fit: [400, 300], align: "center" });
      } catch (err) {
        doc.moveDown().text("图片加载失败");
      }
    }

    doc.end();

  } else if (format === "ppt") {
    const pptx = new PptxGenJS();

    let slide = pptx.addSlide();
    slide.addText("市场进入策略分析报告", { x: 1, y: 0.5, fontSize: 24, bold: true, color: "0088CC" });
    slide.addText("Dify 分析结果：", { x: 0.5, y: 1.5, fontSize: 16, color: "000000" });
    slide.addText(lastAnalysisResult.text, { x: 0.5, y: 2, w: 8, h: 2, fontSize: 14, color: "00AA00" });

    // 表格
    slide.addTable(lastAnalysisResult.conclusions, {
      x: 0.5,
      y: 4,
      w: 8,
      h: 2,
      colW: [3, 5],
      fontSize: 14
    });

    // 图片
    if (lastAnalysisResult.image) {
      slide.addImage({ path: lastAnalysisResult.image, x: 5, y: 1, w: 3, h: 2 });
    }

    const buffer = await pptx.write("nodebuffer");
    res.setHeader("Content-Disposition", "attachment; filename=report.pptx");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    res.send(buffer);

  } else {
    res.status(400).send("暂不支持该格式");
  }
});

app.listen(3000, () => {
  console.log("✅ 服务器运行在 http://localhost:3000");
});

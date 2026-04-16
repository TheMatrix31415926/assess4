// Load environment variables FIRST
require("dotenv").config();

const express = require("express");
const multer = require("multer");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const OpenAI = require("openai");

const app = express();
app.use(express.json());

// OpenAI setup
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Secret key
const SECRET = "mysecret";

// In-memory user store
let users = [];

// ================= AUTH ROUTES =================

// Register
app.post("/register", async (req, res) => {
  const { username, password } = req.body;

  const hashedPassword = await bcrypt.hash(password, 10);

  users.push({ username, password: hashedPassword });

  res.send("User registered");
});

// Login
app.post("/login", async (req, res) => {
  const { username, password } = req.body;

  const user = users.find(u => u.username === username);
  if (!user) return res.send("User not found");

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.send("Wrong password");

  const token = jwt.sign({ username }, SECRET);

  res.json({ token });
});

// Auth Middleware
function auth(req, res, next) {
  const token = req.headers["authorization"];

  if (!token) return res.send("Access denied");

  try {
    const data = jwt.verify(token, SECRET);
    req.user = data;
    next();
  } catch {
    res.send("Invalid token");
  }
}

// Protected route
app.get("/dashboard", auth, (req, res) => {
  res.send("Welcome to dashboard " + req.user.username);
});

// ================= FILE UPLOAD + RAG PIPELINE =================

// Multer setup
const upload = multer({ dest: "uploads/" });

// Upload + Process Route
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const file = req.file;

    if (!file) {
      return res.send("No file uploaded");
    }

    // 1. Read file content
    const content = fs.readFileSync(file.path, "utf-8");

    // 2. Create embeddings
    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: content,
    });

    const embedding = embeddingResponse.data[0].embedding;

    // 3. Generate summary using LLM
    const summaryResponse = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: "You are a helpful assistant that summarizes documents.",
        },
        {
          role: "user",
          content: content,
        },
      ],
    });

    const summary = summaryResponse.choices[0].message.content;

    res.json({
      message: "File processed successfully",
      summary: summary,
      embedding_length: embedding.length,
    });

  } catch (error) {
    console.error(error);
    res.status(500).send("Error processing file");
  }
});

// ================= START SERVER =================

app.listen(3000, () => {
  console.log("Server running on port 3000");
});
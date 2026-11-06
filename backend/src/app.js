
import "dotenv/config";
import express from "express";
import cors from "cors";

import userRoutes from "./routes/user.routes.js";
import certificateRoutes from "./routes/certificate.routes.js";
import categoryRoutes from "./routes/category.routes.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
  })
);

app.use(express.json());

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/users", userRoutes);
app.use("/certificates", certificateRoutes);
app.use("/categories", categoryRoutes);

// Tratamento global de erros
app.use((error, req, res, next) => {
  console.error("Erro:", error);

  if (error.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({
      message: "O arquivo deve possuir no máximo 5 MB.",
    });
  }

  if (
    error.message ===
    "Tipo de arquivo inválido. Apenas PDF, PNG e JPG/JPEG são permitidos."
  ) {
    return res.status(400).json({
      message: error.message,
    });
  }

  return res.status(500).json({
    message: "Erro interno do servidor.",
  });
});

app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});

export default app;

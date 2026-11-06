
import {
  selectCertificatesByUser,
  selectCertificateByIdAndUser,
  insertCertificate,
  updateCertificateByUser,
  deleteCertificateByUser,
} from "../model/certificateModel.js";

import { selectCategoryByIdAndUser } from "../model/categoryModel.js";
import supabase from "../config/supabase.js";

import { randomUUID } from "crypto";
import path from "path";

// ==========================================
// CONFIGURAÇÕES DO STORAGE
// ==========================================

const BUCKET_NAME = "certificates";

const MIME_EXTENSIONS = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
};

const EXTENSION_MIME_TYPES = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

// ==========================================
// VALIDAR URL
// ==========================================

const isValidUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

// ==========================================
// VALIDAR DATA
// ==========================================

const isValidDate = (value) => {
  if (!value) return false;

  const date = new Date(`${value}T00:00:00`);

  return !Number.isNaN(date.getTime());
};

// ==========================================
// VALIDAR ID
// ==========================================

const isValidId = (id) => {
  return Number.isInteger(Number(id)) && Number(id) > 0;
};

// ==========================================
// VALIDAR DADOS DO CERTIFICADO
// ==========================================

const validateCertificateData = ({
  name_certificate,
  institution_certificate,
  id_category,
  date_conclusion,
  date_validity,
  hours_certificate,
  certification_code,
  validation_link,
}) => {
  if (!name_certificate?.trim()) {
    return "Informe o nome do certificado.";
  }

  if (name_certificate.trim().length > 250) {
    return "O nome do certificado deve possuir no máximo 250 caracteres.";
  }

  if (!institution_certificate?.trim()) {
    return "Informe a instituição.";
  }

  if (institution_certificate.trim().length > 250) {
    return "A instituição deve possuir no máximo 250 caracteres.";
  }

  if (
    id_category === undefined ||
    id_category === null ||
    id_category === ""
  ) {
    return "Selecione uma categoria.";
  }

  if (!isValidId(id_category)) {
    return "A categoria selecionada é inválida.";
  }

  if (!date_conclusion) {
    return "Informe a data de emissão.";
  }

  if (!isValidDate(date_conclusion)) {
    return "A data de emissão é inválida.";
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const conclusionDate = new Date(`${date_conclusion}T00:00:00`);

  if (conclusionDate > today) {
    return "A data de emissão não pode ser futura.";
  }

  if (date_validity) {
    if (!isValidDate(date_validity)) {
      return "A data de validade é inválida.";
    }

    const validityDate = new Date(`${date_validity}T00:00:00`);

    if (validityDate < conclusionDate) {
      return "A data de validade não pode ser anterior à data de emissão.";
    }
  }

  if (
    hours_certificate === undefined ||
    hours_certificate === null ||
    hours_certificate === ""
  ) {
    return "Informe a carga horária.";
  }

  const hours = Number(hours_certificate);

  if (!Number.isInteger(hours) || hours <= 0) {
    return "A carga horária deve ser um número inteiro maior que zero.";
  }

  if (certification_code && certification_code.trim().length > 250) {
    return "O código de certificação deve possuir no máximo 250 caracteres.";
  }

  if (validation_link) {
    if (!isValidUrl(validation_link.trim())) {
      return "Informe um link de validação válido.";
    }

    if (validation_link.trim().length > 500) {
      return "O link de validação deve possuir no máximo 500 caracteres.";
    }
  }

  return null;
};

// ==========================================
// VALIDAR CATEGORIA DO USUÁRIO
// ==========================================

async function validateUserCategory(id_category, id_user) {
  if (!isValidId(id_category)) {
    return false;
  }

  const category = await selectCategoryByIdAndUser(
    Number(id_category),
    id_user
  );

  return Boolean(category);
}

// ==========================================
// GERAR CAMINHO DO ARQUIVO
// ==========================================

const generateStoragePath = (id_user, mimetype) => {
  const extension = MIME_EXTENSIONS[mimetype];

  if (!extension) {
    throw new Error("Tipo de arquivo não permitido.");
  }

  return `${id_user}/${randomUUID()}${extension}`;
};

// ==========================================
// UPLOAD PARA O SUPABASE STORAGE
// ==========================================

async function uploadCertificateFile(file, id_user) {
  if (!file) return null;

  const storagePath = generateStoragePath(id_user, file.mimetype);

  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(storagePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (error) {
    console.error("Erro no upload para Supabase:", error);
    throw new Error("Não foi possível armazenar o arquivo.");
  }

  return storagePath;
}

// ==========================================
// REMOVER ARQUIVO DO SUPABASE STORAGE
// ==========================================

async function removeStorageFile(filePath) {
  if (!filePath) return;

  // Evita tentar remover caminhos antigos do armazenamento local.
  const normalizedPath = filePath.replace(/^\/+/, "");

  if (
    normalizedPath.startsWith("uploads/") ||
    normalizedPath.includes("://")
  ) {
    return;
  }

  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .remove([normalizedPath]);

  if (error) {
    console.error("Erro ao remover arquivo do Supabase:", error);
  }
}

// ==========================================
// BUSCAR ARQUIVO NO SUPABASE STORAGE
// ==========================================

async function getStorageFile(filePath) {
  const normalizedPath = filePath.replace(/^\/+/, "");

  if (
    normalizedPath.startsWith("uploads/") ||
    normalizedPath.includes("://")
  ) {
    return null;
  }

  const { data, error } = await supabase.storage
    .from(BUCKET_NAME)
    .download(normalizedPath);

  if (error || !data) {
    console.error("Erro ao buscar arquivo no Supabase:", error);

    return null;
  }

  const buffer = Buffer.from(await data.arrayBuffer());

  const extension = path.extname(normalizedPath).toLowerCase();

  const contentType =
    data.type ||
    EXTENSION_MIME_TYPES[extension] ||
    "application/octet-stream";

  return {
    buffer,
    contentType,
    extension,
  };
}

// ==========================================
// BUSCAR CERTIFICADOS
// ==========================================

async function getCertificates(req, res) {
  try {
    const id_user = req.user.id;

    const certificates = await selectCertificatesByUser(id_user);

    return res.status(200).json(certificates);
  } catch (error) {
    console.error("Erro ao buscar certificados:", error);

    return res.status(500).json({
      message: "Erro ao buscar certificados.",
    });
  }
}

// ==========================================
// BUSCAR CERTIFICADO POR ID
// ==========================================

async function getCertificateById(req, res) {
  try {
    const { id } = req.params;
    const id_user = req.user.id;

    if (!isValidId(id)) {
      return res.status(400).json({
        message: "ID do certificado inválido.",
      });
    }

    const certificate = await selectCertificateByIdAndUser(
      Number(id),
      id_user
    );

    if (!certificate) {
      return res.status(404).json({
        message: "Certificado não encontrado.",
      });
    }

    return res.status(200).json(certificate);
  } catch (error) {
    console.error("Erro ao buscar certificado:", error);

    return res.status(500).json({
      message: "Erro ao buscar certificado.",
    });
  }
}

// ==========================================
// CADASTRAR CERTIFICADO
// ==========================================

async function createCertificate(req, res) {
  let uploadedStoragePath = null;

  try {
    const id_user = req.user.id;

    const validationError = validateCertificateData(req.body);

    if (validationError) {
      return res.status(400).json({
        message: validationError,
      });
    }

    const {
      name_certificate,
      institution_certificate,
      id_category,
      date_conclusion,
      date_validity,
      hours_certificate,
      certification_code,
      validation_link,
      description,
    } = req.body;

    const categoryIsValid = await validateUserCategory(
      id_category,
      id_user
    );

    if (!categoryIsValid) {
      return res.status(400).json({
        message: "A categoria selecionada é inválida.",
      });
    }

    // Primeiro, envia o arquivo ao Storage.
    if (req.file) {
      uploadedStoragePath = await uploadCertificateFile(
        req.file,
        id_user
      );
    }

    const certificateData = {
      id_user,

      name_certificate: name_certificate.trim(),

      institution_certificate: institution_certificate.trim(),

      id_category: Number(id_category),

      date_conclusion,

      date_validity: date_validity || null,

      hours_certificate: Number(hours_certificate),

      certification_code: certification_code?.trim() || null,

      validation_link: validation_link?.trim() || null,

      description: description?.trim() || null,

      file_path: uploadedStoragePath,
    };

    const certificate = await insertCertificate(certificateData);

    return res.status(201).json({
      message: "Certificado cadastrado com sucesso.",
      certificate,
    });
  } catch (error) {
    console.error("Erro ao cadastrar certificado:", error);

    // Se o banco falhar, remove o arquivo enviado.
    if (uploadedStoragePath) {
      await removeStorageFile(uploadedStoragePath);
    }

    if (error.code === "23503") {
      return res.status(400).json({
        message: "A categoria selecionada é inválida.",
      });
    }

    return res.status(500).json({
      message: "Erro ao cadastrar certificado.",
    });
  }
}

// ==========================================
// ATUALIZAR CERTIFICADO
// ==========================================

async function updateCertificateController(req, res) {
  let newStoragePath = null;

  try {
    const { id } = req.params;
    const id_user = req.user.id;

    if (!isValidId(id)) {
      return res.status(400).json({
        message: "ID do certificado inválido.",
      });
    }

    const validationError = validateCertificateData(req.body);

    if (validationError) {
      return res.status(400).json({
        message: validationError,
      });
    }

    const currentCertificate = await selectCertificateByIdAndUser(
      Number(id),
      id_user
    );

    if (!currentCertificate) {
      return res.status(404).json({
        message: "Certificado não encontrado.",
      });
    }

    const {
      name_certificate,
      institution_certificate,
      id_category,
      date_conclusion,
      date_validity,
      hours_certificate,
      certification_code,
      validation_link,
      description,
    } = req.body;

    const categoryIsValid = await validateUserCategory(
      id_category,
      id_user
    );

    if (!categoryIsValid) {
      return res.status(400).json({
        message: "A categoria selecionada é inválida.",
      });
    }

    // Se houver novo arquivo, envia primeiro ao Storage.
    if (req.file) {
      newStoragePath = await uploadCertificateFile(
        req.file,
        id_user
      );
    }

    const newFilePath = newStoragePath || currentCertificate.file_path;

    const certificateData = {
      name_certificate: name_certificate.trim(),

      institution_certificate: institution_certificate.trim(),

      id_category: Number(id_category),

      date_conclusion,

      date_validity: date_validity || null,

      hours_certificate: Number(hours_certificate),

      certification_code: certification_code?.trim() || null,

      validation_link: validation_link?.trim() || null,

      description: description?.trim() || null,

      file_path: newFilePath,
    };

    const certificate = await updateCertificateByUser(
      Number(id),
      id_user,
      certificateData
    );

    if (!certificate) {
      if (newStoragePath) {
        await removeStorageFile(newStoragePath);
      }

      return res.status(404).json({
        message: "Certificado não encontrado.",
      });
    }

    // Só remove o arquivo antigo depois de atualizar o banco.
    if (newStoragePath && currentCertificate.file_path) {
      await removeStorageFile(currentCertificate.file_path);
    }

    return res.status(200).json({
      message: "Certificado atualizado com sucesso.",
      certificate,
    });
  } catch (error) {
    console.error("Erro ao atualizar certificado:", error);

    // Limpa o novo arquivo se a atualização falhar.
    if (newStoragePath) {
      await removeStorageFile(newStoragePath);
    }

    if (error.code === "23503") {
      return res.status(400).json({
        message: "A categoria selecionada é inválida.",
      });
    }

    return res.status(500).json({
      message: "Erro ao atualizar certificado.",
    });
  }
}

// ==========================================
// EXCLUIR CERTIFICADO
// ==========================================

async function deleteCertificateController(req, res) {
  try {
    const { id } = req.params;
    const id_user = req.user.id;

    if (!isValidId(id)) {
      return res.status(400).json({
        message: "ID do certificado inválido.",
      });
    }

    const certificate = await selectCertificateByIdAndUser(
      Number(id),
      id_user
    );

    if (!certificate) {
      return res.status(404).json({
        message: "Certificado não encontrado.",
      });
    }

    const deletedCertificate = await deleteCertificateByUser(
      Number(id),
      id_user
    );

    if (!deletedCertificate) {
      return res.status(404).json({
        message: "Certificado não encontrado.",
      });
    }

    // O registro já foi removido. A falha no Storage não desfaz
    // a exclusão do certificado no banco.
    if (certificate.file_path) {
      await removeStorageFile(certificate.file_path);
    }

    return res.status(200).json({
      message: "Certificado excluído com sucesso.",
      certificate: deletedCertificate,
    });
  } catch (error) {
    console.error("Erro ao excluir certificado:", error);

    return res.status(500).json({
      message: "Erro ao excluir certificado.",
    });
  }
}

// ==========================================
// DOWNLOAD
// ==========================================

async function downloadCertificate(req, res) {
  try {
    const { id } = req.params;
    const id_user = req.user.id;

    if (!isValidId(id)) {
      return res.status(400).json({
        message: "ID do certificado inválido.",
      });
    }

    const certificate = await selectCertificateByIdAndUser(
      Number(id),
      id_user
    );

    if (!certificate) {
      return res.status(404).json({
        message: "Certificado não encontrado.",
      });
    }

    if (!certificate.file_path) {
      return res.status(404).json({
        message: "Este certificado não possui um arquivo.",
      });
    }

    const file = await getStorageFile(certificate.file_path);

    if (!file) {
      return res.status(404).json({
        message: "Arquivo não encontrado.",
      });
    }

    const fileName = `${certificate.name_certificate}${file.extension}`;

    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Length", file.buffer.length);
    res.setHeader("X-Content-Type-Options", "nosniff");

    return res
      .status(200)
      .attachment(fileName)
      .send(file.buffer);
  } catch (error) {
    console.error("Erro ao baixar certificado:", error);

    return res.status(500).json({
      message: "Erro ao baixar certificado.",
    });
  }
}

// ==========================================
// PREVIEW
// ==========================================

async function previewCertificate(req, res) {
  try {
    const { id } = req.params;
    const id_user = req.user.id;

    if (!isValidId(id)) {
      return res.status(400).json({
        message: "ID do certificado inválido.",
      });
    }

    const certificate = await selectCertificateByIdAndUser(
      Number(id),
      id_user
    );

    if (!certificate) {
      return res.status(404).json({
        message: "Certificado não encontrado.",
      });
    }

    if (!certificate.file_path) {
      return res.status(404).json({
        message: "Este certificado não possui um arquivo.",
      });
    }

    const file = await getStorageFile(certificate.file_path);

    if (!file) {
      return res.status(404).json({
        message: "Arquivo não encontrado.",
      });
    }

    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Length", file.buffer.length);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");

    return res.status(200).send(file.buffer);
  } catch (error) {
    console.error("Erro ao visualizar certificado:", error);

    return res.status(500).json({
      message: "Erro ao visualizar certificado.",
    });
  }
}

// ==========================================
// EXPORTS
// ==========================================

export {
  getCertificates,
  getCertificateById,
  createCertificate,
  updateCertificateController,
  deleteCertificateController,
  downloadCertificate,
  previewCertificate,
};

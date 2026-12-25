import crypto from 'crypto';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { env } from '../config/env';
import { AppError } from './errorHandler';

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOCUMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ensureDir = (dirPath: string): void => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

const createUploader = (folder: 'receipts' | 'documents', allowedMimes: Set<string>) => {
  const targetDir = path.join(env.uploadDir, folder);
  ensureDir(targetDir);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureDir(targetDir);
      cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.bin';
      const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
      cb(null, uniqueName);
    },
  });

  return multer({
    storage,
    limits: {
      fileSize: env.maxUploadMb * 1024 * 1024,
    },
    fileFilter: (_req, file, cb) => {
      if (!allowedMimes.has(file.mimetype)) {
        cb(
          new AppError(
            400,
            'INVALID_FILE_TYPE',
            `Unsupported file type: ${file.mimetype}`,
          ),
        );
        return;
      }
      cb(null, true);
    },
  });
};

export const uploadReceipt = createUploader('receipts', IMAGE_MIME_TYPES);
export const uploadDocument = createUploader('documents', DOCUMENT_MIME_TYPES);

export const buildProtectedFileUrl = (
  folder: 'receipts' | 'documents',
  filename: string,
): string => `/api/v1/files/${folder}/${filename}`;

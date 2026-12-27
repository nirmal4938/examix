import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "../config/env";

export interface StorageAdapter {
  put(key: string, data: Buffer, contentType: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

class LocalStorage implements StorageAdapter {
  constructor(private readonly root: string) {}

  async put(key: string, data: Buffer): Promise<string> {
    const filePath = path.resolve(this.root, key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, data);
    return filePath;
  }

  async get(key: string): Promise<Buffer> {
    return readFile(path.isAbsolute(key) ? key : path.resolve(this.root, key));
  }

  async delete(key: string): Promise<void> {
    await unlink(path.isAbsolute(key) ? key : path.resolve(this.root, key));
  }
}

class S3Storage implements StorageAdapter {
  private readonly client: S3Client;
  constructor(private readonly bucket: string) {
    this.client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
          : undefined
    });
  }

  async put(key: string, data: Buffer, contentType: string): Promise<string> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType }));
    return `s3://${this.bucket}/${key}`;
  }

  async get(key: string): Promise<Buffer> {
    const normalizedKey = key.replace(`s3://${this.bucket}/`, "");
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: normalizedKey }));
    if (!result.Body) throw new Error("Stored object is empty");
    return Buffer.from(await result.Body.transformToByteArray());
  }

  async delete(key: string): Promise<void> {
    const normalizedKey = key.replace(`s3://${this.bucket}/`, "");
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: normalizedKey }));
  }
}

export function createStorage(): StorageAdapter {
  if (env.STORAGE_PROVIDER === "s3") {
    if (!env.S3_BUCKET) throw new Error("S3_BUCKET is required when STORAGE_PROVIDER=s3");
    return new S3Storage(env.S3_BUCKET);
  }
  return new LocalStorage(path.resolve(env.LOCAL_STORAGE_DIR));
}

export const storage = createStorage();

/** Receipt uploads in Firebase Storage: receipts/{uid}/{transactionId}/{file} */
import { storage, storageRef, uploadBytes, getDownloadURL, deleteObject } from "./firebase.js";
import { LIMITS } from "./constants.js";

export const receiptsEnabled = () => !!storage;

export function validateReceipt(file) {
  if (!file) return null;
  if (!/^image\/(png|jpe?g|webp|gif|heic|heif)$/i.test(file.type)) return "Receipts must be an image (JPG, PNG, WEBP, GIF or HEIC)";
  if (file.size > LIMITS.receiptMaxBytes) return "Receipt image must be smaller than 5 MB";
  return null;
}

export async function uploadReceipt(uid, txId, file) {
  if (!storage) throw Object.assign(new Error("Storage not configured"), { code: "storage/no-default-bucket" });
  const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-60) || "receipt";
  const path = `receipts/${uid}/${txId}/${Date.now()}_${safe}`;
  const r = storageRef(storage, path);
  await uploadBytes(r, file, { contentType: file.type });
  const url = await getDownloadURL(r);
  return { receiptPath: path, receiptUrl: url };
}

export async function deleteReceiptFile(path) {
  if (!storage || !path) return;
  try {
    await deleteObject(storageRef(storage, path));
  } catch (err) {
    if (err.code !== "storage/object-not-found") throw err;
  }
}

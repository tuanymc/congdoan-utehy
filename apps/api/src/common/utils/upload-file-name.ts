/**
 * Multer (busboy) đọc tên file trong multipart theo latin1, nên tên UTF-8 tiếng Việt thành
 * "TrÆ°á»ng". Chỉ giải mã lại khi chuỗi toàn ký tự ≤ U+00FF và byte tạo ra là UTF-8 hợp lệ,
 * để tên đã đúng (có ký tự như "ư", "ạ") giữ nguyên.
 */
export function decodeUploadFileName(name: string): string {
  if (!name || /[^\u0000-\u00ff]/.test(name) || !/[\u0080-\u00ff]/.test(name)) return name;
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return decoded.includes("\uFFFD") ? name : decoded;
}

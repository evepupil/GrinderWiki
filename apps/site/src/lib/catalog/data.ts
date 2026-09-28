import raw from "@/data/grinders.json";
import { catalogSchema, type Product } from "./types";

/**
 * 读取旧库导出的样板数据，并按数据规则检查一遍；格式不对时构建直接失败。
 * 只在构建时（服务端组件）调用，数据文件不会整份打进浏览器脚本。
 */
export function loadProducts(): Product[] {
  return catalogSchema.parse(raw).products;
}

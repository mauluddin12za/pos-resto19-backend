import { DEFAULT_STORE_ID, STORE_ID_PATTERN } from "../../modules/stores/stores.model.js";
import { hasStoreAccess } from "../../modules/stores/stores.service.js";

export async function requireStore(req, res, next) {
  const storeId = req.get("X-Store-Id") ?? DEFAULT_STORE_ID;
  if (storeId.length > 64 || !STORE_ID_PATTERN.test(storeId)) {
    return res.status(400).json({ message: "Invalid store ID" });
  }
  if (!(await hasStoreAccess(req.user, storeId))) {
    return res.status(403).json({ message: "You do not have access to this store" });
  }
  req.storeId = storeId;
  res.set("Cache-Control", "private, no-store");
  next();
}

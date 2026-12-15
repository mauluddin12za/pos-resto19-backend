import express from "express";
import Joi from "joi";
import { verifyToken } from "../../common/middlewares/verifyToken.js";
import { requireStore } from "../../common/middlewares/requireStore.js";
import { authorizeRoles } from "../../common/middlewares/authorizeRole.js";
import { validate } from "../../common/middlewares/validation.js";
import { MAX_STOCK } from "./stock.model.js";
import * as service from "./stock.service.js";

const router = express.Router();
const quantity = Joi.number().integer().min(0).max(MAX_STOCK);
const id = Joi.number().integer().min(1).max(MAX_STOCK).required();
const direction = Joi.string().valid("in", "out");
const fields = {
  sku: Joi.string().trim().uppercase().pattern(/^[A-Z0-9][A-Z0-9._-]{0,47}$/).allow("", null),
  name: Joi.string().trim().max(120),
  unit: Joi.string().trim().max(32),
  category: Joi.string().trim().max(64).allow(""),
  location: Joi.string().trim().max(64).allow(""),
  reorderLevel: quantity,
};
const paging = {
  page: Joi.number().integer().min(1).max(1_000_000).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(15),
  search: Joi.string().trim().max(150).allow("").default(""),
};

const listItems = Joi.object({
  ...paging,
  status: Joi.string().valid("active", "low", "out", "archived").default("active"),
});
const listMovements = Joi.object({ ...paging, kind: direction });
const newItem = Joi.object({
  ...fields,
  name: fields.name.required(),
  unit: fields.unit.required(),
  openingQuantity: quantity.default(0),
}).required();
const itemUpdate = Joi.object({ ...fields, archived: Joi.boolean() }).min(1).required();
const movement = Joi.object({
  itemId: id,
  kind: direction.required(),
  amount: quantity.min(1).required(),
  note: Joi.string().trim().allow("").max(240).default(""),
}).required();

function queryFor(schema, req) {
  const { error, value } = schema.validate(req.query);
  if (error) throw Object.assign(new Error("Filter atau halaman tidak valid."), { status: 400 });
  return value;
}

router.use(verifyToken, requireStore, authorizeRoles("admin", "superadmin"));
router.param("id", (req, res, next, value) => {
  if (id.validate(value).error) return res.status(400).json({ message: "ID stok tidak valid." });
  req.stockId = Number(value);
  next();
});

router.get("/summary", async (req, res) => {
  res.json({ data: await service.getSummary(req.storeId) });
});
router.get("/items", async (req, res) => {
  res.json(await service.getItems(req.storeId, queryFor(listItems, req)));
});
router.post("/items", validate(newItem), async (req, res) => {
  res.status(201).json({ data: await service.createItem(req.storeId, req.body, req.user.userId) });
});
router.patch("/items/:id", validate(itemUpdate), async (req, res) => {
  res.json({ data: await service.updateItem(req.storeId, req.stockId, req.body) });
});
router.get("/movements", async (req, res) => {
  res.json(await service.getMovements(req.storeId, queryFor(listMovements, req)));
});
router.post("/movements", validate(movement), async (req, res) => {
  res.status(201).json({ data: await service.adjustStock(req.storeId, req.body, req.user.userId) });
});
router.use((error, req, res, next) => {
  if (error.name === "SequelizeUniqueConstraintError") {
    return res.status(409).json({ message: "Kode stok sudah digunakan di toko ini." });
  }
  next(error);
});

export default router;

import express from "express";
import * as controller from "./menus.controller.js";
import { authorizeRoles } from "../../common/middlewares/authorizeRole.js";
import { verifyToken } from "../../common/middlewares/verifyToken.js";
import { requireStore } from "../../common/middlewares/requireStore.js";
import { validate } from "../../common/middlewares/validation.js"
import { createMenuSchema, updateMenuSchema } from "./menus.schema.js";

const router = express.Router();

// GET all menus
router.get("/", verifyToken, requireStore, controller.getMenus);

// GET menu by ID
router.get("/:menuId", verifyToken, requireStore, controller.getMenuById);

// CREATE menu
router.post("/", verifyToken, requireStore, validate(createMenuSchema), controller.createMenu);

// UPDATE menu (admin only)
router.patch(
   "/:menuId",
   verifyToken,
   requireStore,
   authorizeRoles("superadmin"),
   validate(updateMenuSchema),
   controller.updateMenu,
);

// DELETE menu (superadmin only)
router.delete(
   "/:menuId",
   verifyToken,
   requireStore,
   authorizeRoles("superadmin"),
   controller.deleteMenu,
);

export default router;

import Menu from "./menus.model.js";
import Category from "../categories/categories.model.js";
import OrderDetail from "../order-details/orderDetails.model.js";
import { Op, fn, col, literal } from "sequelize";
import { buildQueryOptions } from "../../utils/queryBuilder.js";
import messages from "../../utils/messages.js";
import { validateImageUpload } from "../../utils/validation.js";
import { uploadImageToCloudinary } from "../../utils/cloudinaryHelper.js";
import dotenv from "dotenv";
dotenv.config();

// GET MENUS
export const getMenus = async (storeId, query = {}) => {
  // --- SEARCH ---
  const keyword = query.searchQuery?.trim().slice(0, 50);
  delete query.searchQuery;

  let searchCondition = null;

  if (keyword) {
    searchCondition = {
      [Op.or]: [
        { menuName: { [Op.like]: `%${keyword}%` } },
        { "$category.categoryName$": { [Op.like]: `%${keyword}%` } },
      ],
    };
  }

  // --- DEFAULT SORT ---
  if (!query.sort) query.sort = "-menuId";

  const queryOptions = buildQueryOptions(query, {
    allowedFields: ["menuName", "price", "stock", "categoryId"],
    allowedSort: [
      "menuName",
      "price",
      "stock",
      "menuId",
      "orderCount",
    ],
  });

  const where = {
    storeId,
    [Op.and]: [
      queryOptions.where,
      ...(searchCondition ? [searchCondition] : []),
    ],
  };

  // --- SORT ---
  let order = queryOptions.order;

  if (query.sort === "orderCount") {
    order = [[literal("orderCount"), "ASC"]];
  } else if (query.sort === "-orderCount") {
    order = [[literal("orderCount"), "DESC"]];
  }

  const rows = await Menu.findAll({
    ...queryOptions,
    where,
    order,

    include: [
      {
        model: Category,
        where: { storeId },
        attributes: ["categoryId", "categoryName"],
        required: false,
      },
      {
        model: OrderDetail,
        where: { storeId },
        attributes: [],
        required: false,
      },
    ],

    attributes: [
      "menuId",
      "categoryId",
      "menuName",
      "menuDescription",
      "price",
      "isCustomPrice",
      "stock",
      [
        fn("COALESCE", fn("SUM", col("orderDetails.quantity")), 0),
        "orderCount",
      ],
      "menuImageUrl",
    ],

    group: ["menus.menuId", "category.categoryId"],
    subQuery: false,
  });

  const totalItems = await Menu.count({
    where,
    include: [{ model: Category, where: { storeId }, required: false }],
    distinct: true,
    col: "menuId",
  });

  const totalPages = Math.ceil(totalItems / queryOptions.limit);

  return {
    data: rows,
    pagination: {
      ...queryOptions.pagination,
      totalItems,
      totalPages,
      hasNextPage:
        queryOptions.pagination.currentPage < totalPages,
    },
  };
};

// GET BY ID
export const getMenuById = async (storeId, id) => {
  const menu = await Menu.findOne({
    where: { storeId, menuId: id },
    include: [
      {
        model: Category,
        where: { storeId },
        attributes: ["categoryId", "categoryName"],
        required: false,
      },
    ],
  });

  if (!menu) {
    const error = new Error("Menu not found");
    error.status = 404;
    throw error;
  }

  return menu;
};

// CREATE (WITH TRANSACTION)
export const createMenu = async (storeId, data, imageData) => {
  const t = await Menu.sequelize.transaction();

  try {
    const { menuName, categoryId } = data;
    const imageFile = imageData ? imageData.menuImage : null;

    let menuImageUrl = data.menuImageUrl || null;

    const exists = await Menu.findOne({
      where: { storeId, menuName },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (exists) {
      const error = new Error(messages.duplicate_name.replace("%{name}", "Menu"));
      error.status = 409;
      throw error;
    }

    const category = await Category.findOne({
      where: { storeId, categoryId },
      transaction: t,
    });

    if (!category) {
      const error = new Error(messages.x_invalid.replace("%{name}", "Category"));
      error.status = 400;
      throw error;
    }

    // Handle image upload (if provided)
    if (imageFile) {
      const maxImages = 1;
      const maxImageSize = 10 * 1024 * 1024;

      const imageValidationError = validateImageUpload(
        imageFile,
        maxImages,
        maxImageSize,
      );

      if (imageValidationError) {
        const error = new Error(imageValidationError);
        error.status = 400;
        throw error;
      }

      menuImageUrl = await uploadImageToCloudinary(imageFile, `resto_19/${storeId}`);
    }

    const menu = await Menu.create(
      {
        ...data,
        storeId,
        menuImageUrl,
      },
      { transaction: t },
    );

    await t.commit();

    return menu;
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

// UPDATE (WITH TRANSACTION)
export const updateMenu = async (storeId, menuId, data, imageData) => {
  const t = await Menu.sequelize.transaction();

  try {
    const imageFile = imageData?.menuImage || null;

    const { menuName } = data || {};

    const menu = await Menu.findOne({
      where: { storeId, menuId },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!menu) {
      const error = new Error(messages.x_not_found.replace("%{name}", "Menu"));
      error.status = 404;
      throw error;
    }

    if (data.categoryId !== undefined && data.categoryId !== menu.categoryId) {
      const category = await Category.findOne({
        where: { storeId, categoryId: data.categoryId },
        transaction: t,
      });
      if (!category) {
        throw Object.assign(new Error(messages.x_invalid.replace("%{name}", "Category")), { status: 400 });
      }
    }

    // Duplicate check
    if (menuName && menuName.trim() !== menu.menuName) {
      const existingMenu = await Menu.findOne({
        where: { storeId, menuName: menuName.trim() },
        transaction: t,
      });

      if (existingMenu) {
        const error = new Error(messages.duplicate_name.replace("%{name}", "Menu"));
        error.status = 409;
        throw error;
      }
    }

    let newImageUrl = null;

    if (imageFile) {
      const imageError = validateImageUpload(imageFile, 1, 10 * 1024 * 1024);

      if (imageError) {
        const error = new Error(imageError);
        error.status = 400;
        throw error;
      }

      newImageUrl = await uploadImageToCloudinary(imageFile, `resto_19/${storeId}`);
    }

    // Build update payload
    const updatePayload = {
      ...data,
    };

    if (menuName) {
      updatePayload.menuName = menuName.trim();
    }

    if (newImageUrl) {
      updatePayload.menuImageUrl = newImageUrl;
    }

    // Single source of truth update
    await menu.update(updatePayload, { transaction: t });

    await t.commit();

    return menu;
  } catch (error) {
    await t.rollback();
    throw error;
  }
};

// DELETE (SAFE + TRANSACTION)
export const deleteMenu = async (storeId, id) => {
  const t = await Menu.sequelize.transaction();

  try {
    const menu = await Menu.findOne({
      where: { storeId, menuId: id },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!menu) {
      const error = new Error(messages.x_not_found.replace("%{name}", "Menu"));
      error.status = 404;
      throw error;
    }

    const used = await OrderDetail.findOne({
      where: { storeId, menuId: id },
      transaction: t,
    });
    if (used) {
      throw Object.assign(new Error("Menu is used by an order"), { status: 409 });
    }
    await menu.destroy({ transaction: t });

    await t.commit();
    return menu;
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

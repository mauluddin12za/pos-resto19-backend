import Order from "./orders.model.js";
import Menu from "../menus/menus.model.js";
import messages from "../../utils/messages.js";

export async function findStoreOrder(storeId, orderId, options = {}) {
  const order = await Order.findOne({ ...options, where: { storeId, orderId } });
  if (!order) {
    throw Object.assign(new Error(messages.x_not_found.replace("%{name}", "Order")), { status: 404 });
  }
  return order;
}

export async function updateInventory(storeId, items, previous, transaction) {
  const menuIds = [...new Set([...items, ...previous].map(({ menuId }) => menuId))];
  const menus = await Menu.findAll({
    where: { storeId, menuId: menuIds },
    order: [["menuId", "ASC"]],
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  const inventory = new Map(menus.map((menu) => [menu.menuId, {
    menu,
    stock: menu.stock,
  }]));
  if (inventory.size !== menuIds.length) {
    throw Object.assign(new Error(messages.x_not_found.replace("%{name}", "Menu")), { status: 404 });
  }

  const previousLines = [...previous];
  for (const detail of previous) inventory.get(detail.menuId).stock += detail.quantity;

  const details = items.map((item) => {
    const entry = inventory.get(item.menuId);
    if (entry.stock < item.quantity) {
      throw Object.assign(new Error(messages.insufficient_stock), { status: 400 });
    }
    entry.stock -= item.quantity;

    // Prices already recorded on this order remain available when editing a line.
    const existingIndex = previousLines.findIndex((detail) =>
      detail.menuId === item.menuId &&
      (item.orderDetailId ? detail.orderDetailId === item.orderDetailId : detail.price === item.price),
    );
    const [existing] = existingIndex >= 0 ? previousLines.splice(existingIndex, 1) : [];
    const price = entry.menu.isCustomPrice
      ? item.price ?? existing?.price ?? entry.menu.price
      : existing?.price ?? entry.menu.price;
    return {
      storeId,
      menuId: item.menuId,
      quantity: item.quantity,
      price,
      subtotal: price * item.quantity,
      notes: item.notes ?? "",
    };
  });

  for (const { menu, stock } of inventory.values()) {
    if (stock !== menu.stock) await menu.update({ stock }, { transaction });
  }
  return details;
}

# Point of Sale - Warung 19 (Backend)

This is the backend of a Point of Sale (POS) web application designed for Warung 19, a local restaurant. The system handles core business logic such as managing orders, menus, and transactions, ensuring smooth and efficient restaurant operations.

The backend provides APIs that support the frontend application and manages data flow between the application and the database in real time.

## Upgrade an existing deployment

1. Back up the database and run `npm run test:multi-store` with `DB_NAME` pointing to the pre-upgrade database or a restored backup. The command creates its own temporary schema on the same MySQL server, verifies the migration and store isolation there, and removes that schema when it finishes. Its database account needs permission to create and drop the temporary schema.
2. During a maintenance window, stop the backend to pause writes. With the backend configured for the live database, run `npm run migrate:multi-store` before starting the updated backend or triggering the automatic deployment from `main`. The migration preserves IDs and prices recorded on past orders, adds every existing staff account to `store-1`, and assigns existing categories, menus, orders, order details, payment logs, and expenses to that store. The migration can be run again if interrupted.
3. Deploy the updated frontend. A superadmin can create, rename, and remove eligible stores from **Toko**. Assign staff to stores in the **Pengguna** form. The **Toko aktif** selector displays the names of stores the signed-in user can access. Superadmins can access every store. A new store starts with an empty menu and order list.

## Manajemen Stok

Run `npm run migrate:stock` after the multi-store migration and before starting the updated backend. The deploy workflow applies this migration before reloading PM2. The migration keeps previously saved standalone stock records and makes the stock code optional.

The **Stok** page uses the staff member's active store and has its own stock records. Enter a stock name, unit, and opening balance directly on that page. Stock codes, categories, and locations are free-text fields for organizing these records. **Riwayat mutasi** shows the opening balance and manual changes entered in the stock module.

Stock API requests use the existing authentication and `X-Store-Id` header. Read balances and thresholds at `GET /api/v1/stock/items` and `GET /api/v1/stock/summary`. Use `POST /api/v1/stock/items` and `PATCH /api/v1/stock/items/:id` to manage entries, and `GET` or `POST /api/v1/stock/movements` for movement history and adjustments.

## Store API

| Request | Behavior |
| --- | --- |
| `GET /api/v1/stores` | Lists stores available to the signed-in user |
| `POST /api/v1/stores` | Creates a store from `{ "name": "Store 2" }` as a superadmin and assigns a unique ID. Existing clients can still provide a valid `storeId` |
| `PATCH /api/v1/stores/:storeId` | Updates the display name from `{ "name": "Downtown" }` as a superadmin. Store IDs continue to link existing records and staff assignments |
| `DELETE /api/v1/stores/:storeId` | Removes an empty, unassigned store as a superadmin. The default store and stores with linked records or staff assignments return `409` |
| `POST /api/v1/users` and `PATCH /api/v1/users/:userId` | Accept `storeIds` as an array of store IDs. Account creation defaults to `["store-1"]` if omitted. An update replaces assignments when supplied |

Send `X-Store-Id: store-2` on category, menu, expense, order, order-detail, and payment-log requests. Requests without the header use `store-1` and still require access. Payment log entries are under `/api/v1/payment-logs/entries`. Fixed-price order lines use the menu price from the selected store. Items flagged for custom pricing accept a line price, and existing order lines retain their recorded price when edited.

---

## Features

- Menu management (create, read, update, delete)
- Order processing system
- Transaction handling
- Sales data management
- RESTful API structure
- Database integration

---

## Tech Stack

- Express.js
- Node.js
- MySQL

---

## Purpose

This backend is built to support restaurant operations by handling data processing, order management, and transaction workflows in a centralized and efficient system.

---

## Future Improvements

- Authentication and role-based access (admin/cashier)
- Real-time order updates using WebSocket
- Payment gateway integration
- API security improvements (JWT, rate limiting)

---

## Author

Mauluddin12z  
https://github.com/mauluddin12z

---

## License

This project is open-source and available under the MIT License.

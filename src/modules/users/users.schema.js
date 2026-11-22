import Joi from "joi";
import { STORE_ID_PATTERN } from "../stores/stores.model.js";

const storeIds = Joi.array().items(Joi.string().max(64).pattern(STORE_ID_PATTERN)).unique();

export const createUserSchema = Joi.object({
    name: Joi.string().min(2).max(100).required(),
    username: Joi.string().alphanum().min(3).max(50).required(),
    password: Joi.string().min(6).required(),
    role: Joi.string().valid("admin", "superadmin").required(),
    storeIds,
});

export const updateUserSchema = Joi.object({
    name: Joi.string().min(2).max(100),
    username: Joi.string().alphanum().min(3).max(50),
    password: Joi.string().min(6),
    role: Joi.string().valid("admin", "superadmin"),
    storeIds,
});

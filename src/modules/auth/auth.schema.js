import Joi from "joi";
export { createUserSchema as registerSchema } from "../users/users.schema.js";

export const loginSchema = Joi.object({
    username: Joi.string().required(),
    password: Joi.string().required(),
});

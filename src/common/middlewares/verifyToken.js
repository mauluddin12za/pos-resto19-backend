import jwt from "jsonwebtoken";
import messages from "../../utils/messages.js";
import User from "../../modules/users/users.model.js";

// Extract token from cookie or header
const extractToken = (req) => {
   const cookieToken = req.cookies?.accessToken;

   const headerToken = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.split(" ")[1]
      : null;

   return cookieToken || headerToken;
};

export const verifyToken = async (req, res, next) => {
   const token = extractToken(req);

   if (!token) {
      return next({
         status: 401,
         message: messages.HTTP_STATUS.UNAUTHORIZED.message,
      });
   }

   let decoded;
   try {
      decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
   } catch {
      return next({ status: 401, message: "Invalid or expired token" });
   }
   const user = await User.findByPk(decoded.userId, { attributes: ["userId", "role"] });
   if (!user) return next({ status: 401, message: messages.unauthorized });
   req.user = user.get({ plain: true });
   next();
};

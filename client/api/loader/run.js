import { handleLoaderRequest } from "../../server/loaderHandler.js";

export default function handler(req, res) {
  return handleLoaderRequest(req, res);
}

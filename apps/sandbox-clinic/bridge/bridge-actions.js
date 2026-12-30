import { publicRead } from "../site-actions.js";

export function registerActions(actions) {
  actions.register({
    ...publicRead, availability: "bridge", callerOrigins: ["http://127.0.0.1:8080"],
  });
}

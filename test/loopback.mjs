import { createRequire } from "node:module";
import { Socket } from "node:net";
import axios from "axios";
import { timestamp } from "./fixtures.mjs";

// Keep CLI snapshots aligned with the exchange fixtures, including across child processes.
Date.now = () => timestamp + 1000;

// Fail closed if an SDK switches transport or uses a nested dependency.
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (options?.host !== "127.0.0.1") throw new Error("Offline test blocked external connection");
  return connect.apply(this, args);
};
for (const client of [axios, createRequire(import.meta.url)("axios")]) {
  const http = client.getAdapter("http");
  client.defaults.adapter = (config) => {
    const url = new URL(client.getUri(config));
    return http({
      ...config,
      baseURL: undefined,
      params: undefined,
      proxy: false,
      url: process.env.FIXTURE_ORIGIN + url.pathname + url.search,
    });
  };
}

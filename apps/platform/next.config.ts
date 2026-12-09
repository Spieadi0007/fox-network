import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@fox/shared", "@fox/supabase"],
  experimental: {
    // The client library promises uploads of up to 32 MB (the storage
    // bucket's own limit), but a server action rejects any body over 1 MB by
    // default, so anything bigger than a short PDF failed before our code
    // ran. 33 MB leaves room for the multipart envelope and the other fields.
    serverActions: {
      bodySizeLimit: "33mb",
    },
    // Middleware runs on every /client route and buffers the request body,
    // which it cuts off at 10 MB by default — the upload would arrive
    // truncated even with the server action limit raised.
    proxyClientMaxBodySize: "33mb",
  },
};

export default nextConfig;

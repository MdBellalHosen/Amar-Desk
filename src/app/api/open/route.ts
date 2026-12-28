/** Answers nothing. The visit itself keeps the Face ID lock open: src/proxy.ts sees it, or sends it to /lock. */
export const GET = () => new Response(null, { status: 204 });

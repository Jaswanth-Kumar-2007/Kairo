/**
 * Seams for server capabilities. Spark-first implementations talk to a Cloudflare Worker / R2;
 * a later Blaze migration adds Cloud Functions / Firebase Storage implementations without touching callers.
 * Nothing here is implemented yet; features that need these (AI, vault, Gmail) are intentionally out of scope.
 */
export interface ApiClient {
  call<TReq, TRes>(route: string, body: TReq, opts?: { signal?: AbortSignal }): Promise<TRes>;
}
export interface BlobStore {
  put(key: string, data: Blob | Uint8Array, contentType: string): Promise<void>;
  getUrl(key: string): Promise<string>;
  remove(key: string): Promise<void>;
}
export interface PushSender {
  notifyOtherDevices(payload: { kind: 'sync'; collection: string }): Promise<void>;
}

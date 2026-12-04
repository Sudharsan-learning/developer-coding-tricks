/** Minimal client for Meta's Graph-style APIs (Instagram and Threads share the same shape). */
export async function graph<T = Record<string, unknown>>(
  base: string,
  path: string,
  token: string,
  params: Record<string, string> = {},
  method: "GET" | "POST" = "GET",
): Promise<T> {
  const body = new URLSearchParams({ ...params, access_token: token });
  const url = `${base}/${path}`;
  const res =
    method === "GET" ? await fetch(`${url}?${body}`) : await fetch(url, { method, body });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok || json.error) throw new Error(`${path}: ${json.error?.message ?? `HTTP ${res.status}`}`);
  return json;
}

export type ContainerStatus = "IN_PROGRESS" | "FINISHED" | "ERROR" | "EXPIRED" | "PUBLISHED";

/** Reads the public library. Throws the Thai message of the server when it cannot answer. */
export async function publicGet<T>(
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api/works?${new URLSearchParams(params)}`, {
    signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok)
    throw new Error(body?.error?.message || "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
  return body.data as T;
}

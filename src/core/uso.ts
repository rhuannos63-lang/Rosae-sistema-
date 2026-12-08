/** Mensagens que não são defeito do sistema (internet, senha errada, extensão do navegador). */
export function erroIgnoravel(msg: string): boolean {
  return /Failed to fetch|NetworkError|Load failed|Invalid login credentials|Email not confirmed|ResizeObserver loop|AbortError|The user aborted|Network request failed|ChunkLoadError|dynamically imported module|Sem conexão com o servidor/i.test(msg);
}

/** Sai do app para outro endereço (ida ao Google). Separado para os testes trocarem. */
export function goTo(url: string): void {
  window.location.assign(url);
}

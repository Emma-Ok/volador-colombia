/** Garantiza exhaustividad en `switch` sobre uniones discriminadas. */
export function assertNever(value: never, message = 'Valor no contemplado'): never {
  throw new Error(`${message}: ${JSON.stringify(value)}`);
}

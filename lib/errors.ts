export class ValidationError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

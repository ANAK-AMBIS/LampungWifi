/** Kesalahan yang pesannya aman dikirim ke pengguna, lengkap dengan status HTTP-nya. */
export class PublicError extends Error {
  constructor(status, message, options) {
    super(message, options);
    this.name = "PublicError";
    this.status = status;
  }
}

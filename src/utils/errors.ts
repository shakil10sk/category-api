export class AppError extends Error {
  constructor(public message: string, public statusCode: number = 500) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(msg = "Invalid input") {
    super(msg, 400);
  }
}

export class NotFoundError extends AppError {
  constructor(msg = "Resource not found") {
    super(msg, 404);
  }
}

export class ConflictError extends AppError {
  constructor(msg = "Conflict") {
    super(msg, 409);
  }
}

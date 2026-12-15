export class BookingApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function requestJson<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  idempotencyKey?: string,
  bookingIntent?: "complimentary",
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers:
        body === undefined
          ? undefined
          : {
              "Content-Type": "application/json",
              ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
              ...(bookingIntent ? { "X-Booking-Intent": bookingIntent } : {}),
            },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(
      "Could not reach the studio. Check your connection and try again.",
      { cause: error },
    );
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fallback =
      response.status === 503
        ? "The studio’s booking service is temporarily unavailable. Please try again later."
        : "Your request could not be completed. Please try again.";
    const message =
      typeof data.error === "string"
        ? data.error
        : typeof data.message === "string"
          ? data.message
          : fallback;
    const fields: Record<string, string> = {
      "client.name": "Full name",
      "client.phone": "Mobile number",
      "client.email": "Email address",
      eventDate: "Event date",
      readyByTime: "Ready-by time",
      venueAddress: "Venue address",
      skinTypeAndNotes: "Skin preferences",
      moodboards: "Moodboard",
    };
    const issue = Array.isArray(data.issues) ? data.issues[0] : null;
    const field = issue && fields[issue.path];
    throw new BookingApiError(
      response.status,
      field && typeof issue.message === "string"
        ? `${field}. ${issue.message}`
        : message,
    );
  }
  return data as T;
}

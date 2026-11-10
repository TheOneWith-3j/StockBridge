import { http, HttpResponse, delay } from "msw";
import { services } from "./services";

const scenario = new URLSearchParams(window.location.search).get("scenario") ?? "normal";

export const handlers = [
  http.get("http://localhost:4000/services", async ({ request }) => {
    if (scenario === "primary-down" || scenario === "all-down") {
      await delay(2500);
    }
    return createResponse(request);
  }),
  http.get("http://localhost:4001/services", async ({ request }) => {
    if (scenario === "all-down") {
      await delay(2500);
    }
    return createResponse(request);
  })
];

function createResponse(request: Request) {
  if (scenario === "error") {
    return HttpResponse.json(
      { error: { code: "REGISTRY_UNAVAILABLE", message: "The service registry returned an error.", hint: "Try again in a moment." } },
      { status: 503 }
    );
  }
  if (scenario === "all-down") {
    return HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Registry unavailable." } }, { status: 503 });
  }
  const query = new URL(request.url).searchParams.get("q")?.toLowerCase() ?? "";
  const matches = scenario === "empty"
    ? []
    : services.filter((service) =>
        [service.name, service.description, ...(service.tags ?? [])].join(" ").toLowerCase().includes(query)
      );
  return HttpResponse.json({ services: matches });
}

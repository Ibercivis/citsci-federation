// A problem names a variable and never its value: the log of CI is public, and
// the rendered development file can include `.env.local`.

const withoutComposeEscapes = (rendered) => rendered.replaceAll("$$", "$");

export function environmentValue(service, key) {
  return withoutComposeEscapes(service?.environment?.[key] ?? "");
}

export function environmentProblems(name, service, key, variable) {
  const value = environmentValue(service, key);
  return value === "" || value !== process.env[variable]
    ? [`${name}'s ${key} is not ${variable}`]
    : [];
}

export function healthCheckProblems(name, service) {
  const test = service.healthcheck?.test?.join(" ") ?? "";
  return test.includes("pg_isready") && !test.includes("-h 127.0.0.1")
    ? [
        `${name} runs pg_isready on the socket, where it passes while PostgreSQL is still creating its data`,
      ]
    : [];
}

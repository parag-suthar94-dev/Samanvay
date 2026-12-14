"use client";

import { useCallback, useEffect, useState } from "react";

export function useUrlQueryState(
  key: string,
  defaultValue: string
): [string, (next: string) => void] {
  const [value, setValue] = useState<string>(defaultValue);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const readFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const param = params.get(key);
      setValue(param !== null && param !== "" ? param : defaultValue);
    };

    readFromUrl();
    window.addEventListener("popstate", readFromUrl);
    return () => window.removeEventListener("popstate", readFromUrl);
  }, [key, defaultValue]);

  const setQueryState = useCallback(
    (next: string) => {
      setValue(next);
      if (typeof window === "undefined") return;

      const url = new URL(window.location.href);
      if (!next || next === defaultValue) {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, next);
      }

      const nextRelativeUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, "", nextRelativeUrl);
    },
    [key, defaultValue]
  );

  return [value, setQueryState];
}

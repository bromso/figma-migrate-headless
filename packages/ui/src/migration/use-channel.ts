import { PLUGIN } from "@repo/common/networkSides";
import { useCallback, useEffect, useState } from "react";
import { UI_CHANNEL } from "../app.network";

type PluginEvents = Parameters<typeof PLUGIN.listens>[0] extends never ? never : object;

// Thin wrapper that gives a Promise-returning function bound to a plugin handler name.
export function useRequest<TName extends string, TArgs extends unknown[], TResult>(
  name: TName
): (...args: TArgs) => Promise<TResult> {
  return useCallback(
    (...args: TArgs) =>
      UI_CHANNEL.request(PLUGIN, name as never, args as never) as Promise<TResult>,
    [name]
  );
}

// Subscribes to a one-shot or recurring push from the plugin to the UI.
export function useSubscription<T>(name: string, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const handler = (payload: T) => setValue(payload);
    UI_CHANNEL.registerMessageHandler(name as never, handler as never);
    return () => {
      // monorepo-networker doesn't expose a typed off; replacing with a no-op handler is fine for our scope.
      UI_CHANNEL.registerMessageHandler(name as never, ((..._: unknown[]) => undefined) as never);
    };
  }, [name]);
  return value;
}

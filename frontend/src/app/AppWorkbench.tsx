import { Provider } from "jotai";
import { useState } from "react";

import { AppWorkbenchView } from "./components/AppWorkbenchView";
import { type AppWorkbenchProps, useAppWorkbenchController } from "./useAppWorkbenchController";
import { createWorkbenchViewStore } from "./workbenchViewState";

/** 画面状態をワークベンチ単位のJotaiストアへ閉じ込めます。 */
export function AppWorkbench(props: AppWorkbenchProps) {
  const [viewStore] = useState(() => createWorkbenchViewStore(props.initialAppState));
  return (
    <Provider store={viewStore}>
      <AppWorkbenchContent {...props} />
    </Provider>
  );
}

/** Controller Hookが返すView Modelを認証後シェルへ渡します。 */
function AppWorkbenchContent(props: AppWorkbenchProps) {
  const controller = useAppWorkbenchController(props);
  return <AppWorkbenchView controller={controller} />;
}

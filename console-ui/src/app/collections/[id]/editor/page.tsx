import CollectionEditorPage from "./editor-client";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function CollectionEditorRoute() {
  return <CollectionEditorPage />;
}

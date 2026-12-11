"use client";

import { useState, useCallback, useRef, useSyncExternalStore } from "react";
import Image from "next/image";
import {
  EditorView,
  type ContentLoadState,
  type EditorController,
} from "@/components/EditorView";
import { PlayerView } from "@/components/PlayerView";
import { RailEditor, type EditorMode } from "@/components/RailEditor";
import { ModelPicker } from "@/components/ModelPicker";
import { ModelDropZone } from "@/components/ModelDropZone";
import { Toolbar } from "@/components/Toolbar";
import { ExportButton } from "@/components/ExportButton";
import { ImportRailButton } from "@/components/ImportRailButton";
import { InfoModal } from "@/components/InfoModal";
import type {
  ControlPoint,
  CameraRailSystem,
  KeyMetaPatch,
  RailData,
} from "@/systems/camera-rail";
import type { SceneSystem } from "@/systems/scene";
import { storageGet, storageSet } from "@/lib/storage";
import { localModelNameFromUrl, type LocalModel } from "@/lib/models";
import { openModelsFolder } from "@/lib/model-library";
import { useModelLibrary } from "@/hooks/useModelLibrary";

/** Bundled demo model, used only when the local models folder is empty. */
const FALLBACK_SPLAT_URL = "/default.spz";
const STORAGE_KEY = "railbird:splatUrl";

// Custom event for same-tab storage updates
const STORAGE_UPDATE_EVENT = "railbird-storage-update";

// Subscribe to storage changes (for useSyncExternalStore)
function subscribeToStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(STORAGE_UPDATE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(STORAGE_UPDATE_EVENT, callback);
  };
}

// Get the last chosen model URL ("" if none)
function getStorageSnapshot() {
  return storageGet(STORAGE_KEY) || "";
}

// Server snapshot: nothing chosen yet
function getServerSnapshot() {
  return "";
}

/**
 * Decide which model to show:
 * - the last chosen one, if it still exists (local) or is a hosted URL
 * - otherwise the first model in the local folder
 * - otherwise the bundled demo model
 * Returns null while the local folder hasn't been listed yet, to avoid
 * flashing the wrong model on startup.
 */
function resolveActiveModel(storedUrl: string, models: LocalModel[] | null): string | null {
  const storedLocalName = storedUrl ? localModelNameFromUrl(storedUrl) : null;

  // Hosted URL (or the bundled demo): no need to wait for the folder listing.
  if (storedUrl && storedLocalName === null) return storedUrl;
  if (models === null) return null;

  if (storedLocalName !== null && models.some((m) => m.name === storedLocalName)) {
    return storedUrl;
  }
  return models[0]?.url ?? FALLBACK_SPLAT_URL;
}

export default function Home() {
  const storedUrl = useSyncExternalStore(
    subscribeToStorage,
    getStorageSnapshot,
    getServerSnapshot
  );
  const library = useModelLibrary();
  const splatUrl = resolveActiveModel(storedUrl, library.models);

  const [editorMode, setEditorMode] = useState<EditorMode>("select");
  const [controlPoints, setControlPoints] = useState<ControlPoint[]>([]);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<ContentLoadState>({ status: "idle" });
  // Rail system stored in state since we render based on its presence
  const [railSystem, setRailSystem] = useState<CameraRailSystem | null>(null);

  // Rail edits from the panels go through the editor (see EditorController)
  const editorRef = useRef<EditorController | null>(null);

  // Explains an automatic switch away from a model that couldn't be loaded
  const [notice, setNotice] = useState<string | null>(null);

  const storeModel = useCallback((url: string) => {
    storageSet(STORAGE_KEY, url);
    // Trigger re-render for same-tab updates
    window.dispatchEvent(new Event(STORAGE_UPDATE_EVENT));
  }, []);

  const selectModel = useCallback(
    (url: string) => {
      setNotice(null);
      storeModel(url);
    },
    [storeModel]
  );

  const handleLoadStateChange = useCallback(
    (state: ContentLoadState) => {
      setLoadState(state);
      // A hosted model that fails (link moved, deleted, or blocked) would leave
      // the editor empty: fall back to the local models and say why. Local files
      // keep their error instead, since there's nothing better to switch to.
      if (
        state.status === "error" &&
        localModelNameFromUrl(state.url) === null &&
        state.url !== FALLBACK_SPLAT_URL
      ) {
        setNotice(
          `Couldn't download ${state.url}. The link may have moved or been deleted, so Railbird switched back to your local models.`
        );
        storeModel("");
      }
    },
    [storeModel]
  );

  const { addFiles } = library;
  const handleAddFiles = useCallback(
    async (files: File[]) => {
      const added = await addFiles(files);
      // Show the newly added model right away
      if (added) selectModel(added.url);
    },
    [addFiles, selectModel]
  );

  const handleOpenFolder = useCallback(() => {
    void openModelsFolder();
  }, []);

  const handleSystemsReady = useCallback((_scene: SceneSystem, rail: CameraRailSystem) => {
    setRailSystem(rail);
  }, []);

  const handleDeletePoint = useCallback((id: string) => {
    // Call the delete function exposed by EditorView
    const deleteFunc = (window as unknown as { __deleteControlPoint?: (id: string) => void }).__deleteControlPoint;
    if (deleteFunc) {
      deleteFunc(id);
    }
  }, []);

  const handleUpdatePointMeta = useCallback((id: string, patch: KeyMetaPatch) => {
    editorRef.current?.updatePointMeta(id, patch);
  }, []);

  const handleImportRail = useCallback((data: RailData) => {
    editorRef.current?.replaceRail(data);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <EditorView
        splatUrl={splatUrl}
        className="h-full w-full"
        mode={editorMode}
        selectedPointId={selectedPointId}
        onPointsChange={setControlPoints}
        onSelectPoint={setSelectedPointId}
        onModeChange={setEditorMode}
        onSystemsReady={handleSystemsReady}
        onLoadStateChange={handleLoadStateChange}
        controllerRef={editorRef}
      />
      {/* Drop a model file anywhere to add it */}
      <ModelDropZone onDropFiles={handleAddFiles} />
      {/* Logo - top left */}
      <Image
        src="/railbird.svg"
        alt="Railbird"
        width={94}
        height={36}
        className="absolute top-4 left-4 z-10 h-8 w-auto"
        priority
      />
      {/* Player preview - bottom left */}
      {railSystem && (
        <div className="absolute bottom-4 left-4 z-10 w-[24rem]">
          <PlayerView
            splatUrl={splatUrl}
            rail={railSystem}
            controlPoints={controlPoints}
            selectedPointId={selectedPointId}
          />
        </div>
      )}
      {/* Editor panels - top right */}
      <div className="absolute top-4 right-4 z-10 w-64 max-h-[calc(100vh-6rem)] space-y-3 overflow-y-auto">
        <ModelPicker
          models={library.models}
          currentUrl={splatUrl}
          loadState={loadState}
          upload={library.upload}
          uploadError={library.uploadError}
          notice={notice}
          onSelectUrl={selectModel}
          onAddFiles={handleAddFiles}
          onOpenFolder={handleOpenFolder}
        />
        <RailEditor
          controlPoints={controlPoints}
          selectedPointId={selectedPointId}
          onSelectPoint={setSelectedPointId}
          onDeletePoint={handleDeletePoint}
          onUpdatePointMeta={handleUpdatePointMeta}
        />
      </div>
      {/* Bottom toolbar */}
      <Toolbar mode={editorMode} onModeChange={setEditorMode} />
      {/* Export button and info - bottom right */}
      {railSystem && (
        <div className="absolute bottom-4 right-4 z-10 flex items-center gap-2">
          <InfoModal />
          <ImportRailButton onImport={handleImportRail} />
          <ExportButton rail={railSystem} splatUrl={splatUrl} />
        </div>
      )}
    </main>
  );
}

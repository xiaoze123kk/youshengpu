/** Framework-independent contracts shared by the source, reader and platform adapters. */
export type ScoreFormat = 'guitar-pro' | 'yopu';
export interface ScoreSource {
  kind: 'local' | 'yopu';
  originalName: string;
  sourceId?: string;
  sourceUrl?: string;
}
export interface ScoreCapabilities {canRender: boolean; canPlay: boolean;}
export interface ScoreDocument {
  schemaVersion: 1;
  id: string;
  title: string;
  format: ScoreFormat;
  originalName: string;
  originalRef: string;
  sha256: string;
  parserVersion: string;
  importedAt: string;
  source: ScoreSource;
  capabilities: ScoreCapabilities;
}
export type ImportPhase = 'reading' | 'validating' | 'saving' | 'rendering' | 'preparingAudio' | 'ready' | 'cancelled' | 'failed';
export interface BatchImportItem {name:string;status:'pending'|'reading'|'validating'|'saving'|'saved'|'failed'|'cancelled';document?:ScoreDocument;duplicate?:boolean;error?:string;}
export interface ImportState {operationId: number; phase: ImportPhase; error?: string; document?: ScoreDocument;duplicate?:boolean;batch?:BatchImportItem[];}
export interface MusicPosition {
  performanceIndex: number;
  sessionId: string;
  playbackTick: number;
  milliseconds: number;
  duration: number;
  trackIndex: number;
  staffIndex: number;
  barIndex: number;
  voiceIndex: number;
  beatIndex: number;
  occurrenceIndex: number;
  /** Current occurrence's engine tick span; nextBeatId is omitted at repeats/jumps. */
  playbackCursor?: {beatId:string;startTick:number;endTick:number;nextBeatId?:string;};
}
export interface PerformanceStep {
  performanceIndex:number;barIndex:number;occurrenceIndex:number;startTick:number;endTick:number;
}
export interface LayoutRect {x: number; y: number; width: number; height: number;}
export interface SystemGeometry {index: number; top: number; bottom: number; barIndices: number[];}
export interface BeatGeometry {
  id: string;
  trackIndex?: number;
  staffIndex?: number;
  notation?: 'numbered';
  barIndex: number;
  voiceIndex: number;
  beatIndex: number;
  bounds: LayoutRect;
  /** Bounds covering the complete visible master bar for bar-level playback tint. */
  barBounds?: LayoutRect;
  /** Some tied continuations have no glyph or hit target, but still have a playback span. */
  cursorBounds?: LayoutRect;
  /** Engine note anchor and actual beat end, independent of glyph/hit width. */
  playbackBounds?: {startX:number;endX:number;};
}
export interface RenderFragment {id: string; bounds: LayoutRect; svg: string;}
export interface LayoutSnapshot {
  sessionId: string;
  revision: number;
  width: number;
  height: number;
  systems: SystemGeometry[];
  beats: BeatGeometry[];
  fragments: RenderFragment[];
}
export interface ReaderPage {index: number; top: number; bottom: number; systemIndices: number[]; barIndices: number[];}
export interface PageMap {sessionId: string; revision: number; pages: ReaderPage[];}
export type FollowMode = 'following' | 'freeReading';
export interface LifecycleEvent {kind: 'background' | 'foreground' | 'audioInterrupted' | 'focusGained';}
export interface LifecycleGateway {
  subscribe(listener: (event: LifecycleEvent) => void): () => void;
  acquireAudioFocus(): Promise<boolean>;
  releaseAudioFocus(): Promise<void>;
  dispose(): void;
}

/** Selected files may use opaque Android content URIs; only the platform reads them. */
export interface SelectedFile {ref: string; displayName: string; size: number | null;}
export interface FileGateway {
  selectScore(): Promise<SelectedFile | null>;
  readBytes(file: SelectedFile, signal: AbortSignal): Promise<Uint8Array>;
}
export interface SourceRequest {operationId: string; sourceId: string; url: string;}
export interface SourceResponse {sourceId: string; metadata: Record<string, unknown>; score: Uint8Array;}
export interface SourceGateway {
  importScore(request: SourceRequest, signal: AbortSignal): Promise<SourceResponse>;
  cancel(operationId: string): Promise<void>;
}
/** Paths are relative to app-private storage. Commit must preserve any existing record. */
export interface AtomicStorageGateway {
  /** Coordinate a complete repository operation across browser contexts, when supported. */
  withExclusiveAccess?<T>(work:()=>Promise<T>):Promise<T>;
  listDirectories(path: string): Promise<string[]>;
  readBytes(path: string): Promise<Uint8Array>;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  createDirectory(path: string): Promise<void>;
  commitDirectory(stagingPath: string, finalPath: string): Promise<void>;
  removeDirectory(path: string): Promise<void>;
}
export interface LibraryStorageGateway extends AtomicStorageGateway {
  readLibraryState(): Promise<Uint8Array|null>;
  writeLibraryState(bytes: Uint8Array): Promise<void>;
  removeScore(id:string): Promise<void>;
}

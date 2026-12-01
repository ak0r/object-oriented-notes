import { TFile } from 'obsidian';

export interface OONSettings {
	triggerSymbol: string;
	typeProperty: string;
	subtypeProperty: string;
	noteSeparator: string;
	typesFolder: string;
	basesFolder: string;
	defaultNoteFolder: string;
	templatesFolder: string;
	defaultIcon: string;
	defaultColor: string;
	showTypeIcons: boolean;
	strictMode: boolean;
	maxResults: number;
	includeTriggerInLinkText: boolean;
	/** One template for every type/subtype note — there's no separate subtype shape any more. */
	noteTemplate: string;
	compatibilityMode: boolean;
	showAllTypeIcons: boolean;
	/** Note names/basenames (case-insensitive) OON never classifies, however they'd otherwise qualify. */
	ignoredNames: string[];
	/** Folder paths (and everything under them) OON never classifies or offers in suggestions. */
	ignoredFolders: string[];
	/** Internal bookkeeping, not a user-facing setting: has the one-time first-run Detect notice already fired. */
	hasPromptedDetection: boolean;
	/** Object panel (FR-33): off hides the untyped-notes summary line entirely. */
	objectPanelShowUntyped: boolean;
	/** Object panel (FR-31): off folds subtype groups into their parent type's flat list. */
	objectPanelGroupBySubtype: boolean;
	/** Object panel (FR-29): off hides the "via <property>"/"mentioned" label. */
	objectPanelShowHowLinked: boolean;
	/** Internal bookkeeping, not a user-facing setting: collapsed group keys (type/subtype note paths), persisted across notes (FR-34). */
	objectPanelCollapsed: string[];
}

export const DEFAULT_SETTINGS: OONSettings = {
	triggerSymbol: '@',
	typeProperty: 'types',
	subtypeProperty: 'subtypes',
	noteSeparator: '/',
	typesFolder: '',
	basesFolder: '',
	defaultNoteFolder: '',
	templatesFolder: '',
	defaultIcon: '',
	defaultColor: '',
	showTypeIcons: true,
	strictMode: false,
	maxResults: 10,
	includeTriggerInLinkText: false,
	noteTemplate: '',
	compatibilityMode: false,
	showAllTypeIcons: false,
	ignoredNames: [],
	ignoredFolders: [],
	hasPromptedDetection: false,
	objectPanelShowUntyped: true,
	objectPanelGroupBySubtype: true,
	objectPanelShowHowLinked: true,
	objectPanelCollapsed: [],
};

/** Blank subtype property = flat mode (Must): every subtype feature hides. */
export function isFlatMode(settings: OONSettings): boolean {
	return !settings.subtypeProperty.trim();
}

/** Empty type property = no "@" triggers at all (Must). */
export function isDisabled(settings: OONSettings): boolean {
	return !settings.typeProperty.trim();
}

export type NoteKind = 'type' | 'subtype';

/** How a note was recognized as a type/subtype note — see "Classifying type and subtype notes". */
export type Classification = 'declared' | 'evidence' | 'bootstrap';

export interface ClassifiedNote {
	file: TFile;
	kind: NoteKind;
	name: string;
	aliases: string[];
	icon: string;
	color: string;
	folder: string;
	template: string;
	parentName?: string;
	memberCount: number;
	classification: Classification;
}

export type SuggestItem =
	| { kind: 'type'; note: ClassifiedNote }
	| { kind: 'create-type'; query: string }
	| { kind: 'note'; file: TFile; alias?: string }
	| { kind: 'create-note'; query: string; target: ClassifiedNote }
	| { kind: 'link-only'; query: string };

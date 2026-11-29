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
	typeNoteTemplate: string;
	subtypeNoteTemplate: string;
	compatibilityMode: boolean;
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
	typeNoteTemplate: '',
	subtypeNoteTemplate: '',
	compatibilityMode: false,
};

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
	subtypeNames: string[];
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

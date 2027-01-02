import { useId, useRef, useState } from 'react';
import type { SymptomEntry } from '../domain/assessment';
import type { SymptomGroup, SymptomOption } from '../domain/symptoms';
import { SYMPTOM_GROUPS, toSymptomEntry } from '../domain/symptoms';
import bladder from '../assets/health-icons/bladder.svg?no-inline';
import body from '../assets/health-icons/body.svg?no-inline';
import head from '../assets/health-icons/head.svg?no-inline';
import heart from '../assets/health-icons/heart-organ.svg?no-inline';
import joints from '../assets/health-icons/joints.svg?no-inline';
import liver from '../assets/health-icons/liver.svg?no-inline';
import lungs from '../assets/health-icons/lungs.svg?no-inline';
import neurology from '../assets/health-icons/neurology.svg?no-inline';
import stomach from '../assets/health-icons/stomach.svg?no-inline';
import thyroid from '../assets/health-icons/thyroid.svg?no-inline';
import tissue from '../assets/health-icons/tissue.svg?no-inline';
import { Icon } from './ui/Icon';

export const MAX_SELECTED_SYMPTOMS = 50;

export interface SymptomChecklistProps {
  /** The current selection, as the `symptomEntries` that will be sent. */
  value: SymptomEntry[];
  onChange: (entries: SymptomEntry[]) => void;
  groups?: readonly SymptomGroup[];
  disabled?: boolean;
}

// Decorative anatomy icons support the labels; the labels remain the source of meaning.
const GROUP_ICONS: Record<string, string> = {
  General: body,
  'Skin and nails': tissue,
  'Respiratory and throat': lungs,
  'Heart and circulation': heart,
  Digestive: stomach,
  Urinary: bladder,
  'Head, eyes and neurological': head,
  'Muscles and joints': joints,
  'Mental and mood': neurology,
  'Metabolic and hormonal': thyroid,
  'Liver and other': liver,
};

const GROUP_ALIASES: Record<string, readonly string[]> = {
  General: ['whole body'],
  'Respiratory and throat': ['lungs', 'breathing'],
  'Heart and circulation': ['blood vessels'],
  Digestive: ['stomach', 'belly', 'gut'],
  Urinary: ['urine', 'bladder', 'kidneys'],
  'Head, eyes and neurological': ['brain'],
  'Muscles and joints': ['bones'],
  'Mental and mood': ['emotions'],
  'Metabolic and hormonal': ['thyroid'],
};

// Alternative everyday spellings search the same canonical symptom, without changing what is sent.
const SEARCH_ALIASES: Record<string, readonly string[]> = {
  breathlessness: ['shortness of breath', 'short of breath'],
  diarrhoea: ['diarrhea'],
  headache: ['head ache'],
  stomach_pain: ['stomach ache', 'stomachache'],
  vomiting: ['throwing up'],
};

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
    .trim();

/** FR-P1: structured checklist of known symptoms, grouped by body system. */
export function SymptomChecklist({
  value,
  onChange,
  groups = SYMPTOM_GROUPS,
  disabled = false,
}: SymptomChecklistProps) {
  const groupId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [collapsedResults, setCollapsedResults] = useState<Set<string>>(() => new Set());
  const selected = new Map(value.map((entry) => [entry.rawText, entry]));
  const limitReached = value.length >= MAX_SELECTED_SYMPTOMS;
  const search = normalize(query);
  const selectedOptions = groups.flatMap((group) =>
    group.options.filter((option) => selected.has(option.id)),
  );
  const visibleGroups = groups
    .map((group, index) => {
      const matchesGroup =
        search !== '' &&
        [group.title, ...(GROUP_ALIASES[group.title] ?? [])].some((term) =>
          normalize(term).includes(search),
        );
      const options =
        search && !matchesGroup
          ? group.options.filter((option) =>
              [option.label, ...(SEARCH_ALIASES[option.id] ?? [])].some((term) =>
                normalize(term).includes(search),
              ),
            )
          : group.options;
      return { group, index, options };
    })
    .filter(({ options }) => options.length > 0);
  const resultCount = visibleGroups.reduce((count, item) => count + item.options.length, 0);

  const toggle = (option: SymptomOption) => {
    if (selected.has(option.id)) {
      onChange(value.filter((entry) => entry.rawText !== option.id));
    } else if (!limitReached) {
      onChange([...value, toSymptomEntry(option)]);
    }
  };

  const toggleGroup = (title: string) => {
    const update = (current: Set<string>) => {
      const next = new Set(current);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    };
    if (search) setCollapsedResults(update);
    else setExpanded(update);
  };

  const changeQuery = (text: string) => {
    setQuery(text);
    setCollapsedResults(new Set());
  };

  return (
    <fieldset className="field checklist">
      <legend>Select symptoms</legend>
      <p className="field-hint">
        Search or open a category. Choose up to {MAX_SELECTED_SYMPTOMS} symptoms.
      </p>
      <label className="checklist-search-label" htmlFor={`${groupId}-search`}>
        Search symptoms
      </label>
      <div className="search checklist-search">
        <Icon name="search" size={18} />
        <input
          ref={searchRef}
          id={`${groupId}-search`}
          type="search"
          placeholder="Search symptoms or body area"
          autoComplete="off"
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
        {query && (
          <button
            type="button"
            className="checklist-clear"
            aria-label="Clear symptom search"
            onClick={() => {
              changeQuery('');
              searchRef.current?.focus();
            }}
          >
            Clear
          </button>
        )}
      </div>
      <p className="checklist-summary" role="status">
        {value.length} of {MAX_SELECTED_SYMPTOMS} selected
        {search && ` · ${resultCount} ${resultCount === 1 ? 'match' : 'matches'}`}
      </p>
      {selectedOptions.length > 0 && (
        <div className="checklist-selected" aria-label="Selected symptoms">
          <p>Selected symptoms</p>
          <ul>
            {selectedOptions.map((option) => (
              <li key={option.id}>
                <button
                  type="button"
                  className="checklist-selected-remove"
                  disabled={disabled}
                  aria-label={`Remove ${option.label}`}
                  onClick={() => {
                    toggle(option);
                    searchRef.current?.focus();
                  }}
                >
                  {option.label} <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {visibleGroups.length === 0 && (
        <p className="checklist-empty">
          No symptoms found. Try another word or describe your symptoms in your own words.
        </p>
      )}
      <div className="checklist-groups">
        {visibleGroups.map(({ group, index, options }) => {
          const isExpanded = search
            ? !collapsedResults.has(group.title)
            : expanded.has(group.title);
          const count = group.options.filter((option) => selected.has(option.id)).length;
          const panelId = `${groupId}-group-${index}`;
          const icon = GROUP_ICONS[group.title];
          return (
            <section key={group.title} className="checklist-group">
              <h2 className="checklist-group-title">
                <button
                  type="button"
                  className="checklist-group-toggle"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => toggleGroup(group.title)}
                >
                  {icon && (
                    <span
                      className="checklist-group-icon"
                      aria-hidden="true"
                      style={{ maskImage: `url("${icon}")`, WebkitMaskImage: `url("${icon}")` }}
                    />
                  )}
                  <span className="checklist-group-name">{group.title}</span>
                  {count > 0 && <span className="checklist-group-count">{count} selected</span>}
                  <span className="checklist-group-chevron" aria-hidden="true">
                    <Icon name="chevron" size={18} />
                  </span>
                </button>
              </h2>
              <div id={panelId} hidden={!isExpanded} className="checklist-group-panel">
                <ul>
                  {options.map((option) => {
                    const entry = selected.get(option.id);
                    const checkboxId = `${groupId}-${option.id}`;
                    return (
                      <li
                        key={option.id}
                        className={entry ? 'checklist-item is-checked' : 'checklist-item'}
                      >
                        <input
                          type="checkbox"
                          id={checkboxId}
                          checked={entry !== undefined}
                          disabled={disabled || (!entry && limitReached)}
                          onChange={() => toggle(option)}
                        />
                        <label htmlFor={checkboxId}>{option.label}</label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          );
        })}
      </div>
    </fieldset>
  );
}

// Shape of a station guide (enchanting now; brewing and anvil later).

export interface GuideSection {
  id: string;
  heading: string;
  paragraphs?: string[];
  list?: string[];
  /** Visible note about what this section will cover once written */
  placeholder?: string;
}

export interface GuideContent {
  title: string;
  intro: string;
  /** Visible status note, e.g. that content is a draft */
  status?: string;
  sections: GuideSection[];
}

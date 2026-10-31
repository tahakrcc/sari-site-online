import { useSyncExternalStore } from "react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { brokeragePersonalityTemplate } from '../../convex/lib/brokerageNegotiation';
import {
  DEFAULT_BROKERAGE_CONTENT,
  validateBrokerageContent,
} from "../../convex/lib/brokerageContent";

const settings = {
  searchMinMs: 30000,
  searchMaxMs: 90000,
  cooldownMs: 60000,
  opportunityMs: 3600000,
  conversationMs: 600000,
  maxTurns: 8,
  connectionsReductionPerLevel: 0.03,
  skillUpgradeCosts: [
    10000, 20000, 35000, 55000, 80000, 110000, 150000, 200000, 260000,
  ],
};
type Row = {
  meta: {
    id: string;
    kind: string;
    version: number;
    status: string;
    revision: number;
    key: string;
    title: string;
    updatedAt: number;
  };
  settings: typeof settings | null;
  content: typeof DEFAULT_BROKERAGE_CONTENT | null;
};
const rows: Row[] = [
  {
    meta: {
      id: "content-1",
      kind: "content",
      version: 1,
      status: "draft",
      revision: 0,
      key: "murat",
      title: "Murat",
      updatedAt: 1,
    },
    settings: null,
    content: structuredClone(DEFAULT_BROKERAGE_CONTENT),
  },
  {
    meta: {
      id: "settings-1",
      kind: "settings",
      version: 1,
      status: "draft",
      revision: 0,
      key: "settings",
      title: "Simsarlık ayarları",
      updatedAt: 1,
    },
    settings,
    content: null,
  },
];
let revision = 0;
const listeners = new Set<() => void>();
const changed = () => {
  revision++;
  listeners.forEach((fn) => fn());
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const errorsFor = (row: Row) =>
  row.content
    ? [
        ...validateBrokerageContent(row.content),
        ...(row.content.sceneStorageId
          ? []
          : ["Yayın için bir sahne görseli gerekli."]),
      ]
    : [];
const campaigns:any[]=[];

// Test-only adapter. Never imported by the production application.
export function useQuery(ref: FunctionReference<"query">, args: any) {
  useSyncExternalStore(subscribe, () => revision);
  if (args === "skip") return undefined;
  if(getFunctionName(ref).startsWith('brokerageCampaignAdmin:')){
    const action=getFunctionName(ref).split(':')[1];
    if(action==='list')return {page:campaigns,isDone:true,continueCursor:''};
    const campaign=campaigns.find(r=>r.id===args.id);
    if(action==='preview')return {campaign,valid:!!campaign,errors:[],inheritsNormalRisk:!campaign.candidateIds.length,overlaps:[],rule:'En yüksek öncelik. Özel araç temiz araç garantisi değildir.'};
  }
  const name = getFunctionName(ref).split(":")[1];
  if (name === "list")
    return rows
      .filter((row) => row.meta.kind === args.kind)
      .map((row) => row.meta);
  const row = rows.find((row) => row.meta.id === args.id);
  if (name === "get") return row;
  if (name === "validate") {
    const errors = errorsFor(row!);
    return { valid: !errors.length, errors };
  }
  if (name === "preview") {
    const content = rows.find(
      (row) => row.meta.id === args.contentId,
    )!.content!;
    let currentNode = content.nodes.find(
      (node) => node.id === content.entryNodeId,
    )!;
    const transcript = [{ speaker: "npc", text: currentNode.speech }];
    for (const id of args.path) {
      const choice = currentNode.choices.find((c) => c.id === id)!;
      transcript.push({ speaker: "player", text: choice.text });
      currentNode = content.nodes.find(
        (node) => node.id === choice.nextNodeId,
      )!;
      transcript.push({ speaker: "npc", text: currentNode.speech });
    }
    return {
      valid: true,
      errors: [],
      sandbox: true,
      budget: args.budget,
      damageClass: args.damageClass,
      searchDurationMs: 30000,
      sceneUrl: null,
      currentNode,
      transcript,
    };
  }
}
export function useMutation(ref: FunctionReference<"mutation">) {
  return async (args: any) => {
    if(getFunctionName(ref).startsWith('brokerageCampaignAdmin:')){
      const action=getFunctionName(ref).split(':')[1];
      let campaign=campaigns.find(r=>r.id===args.id);
      if(action==='saveDraft'){
        if(campaign&&campaign.revision!==args.expectedRevision)throw Error('BROKERAGE_STALE_REVISION');
        if(campaign)Object.assign(campaign,args,{revision:campaign.revision+1});
        else {campaign={...args,id:`campaign-${campaigns.length}`,status:'draft',revision:0,startedCount:0,foundCount:0,purchasedCount:0,createdAt:1,updatedAt:1};campaigns.push(campaign);}
      }else{if(!campaign||campaign.revision!==args.expectedRevision)throw Error('BROKERAGE_STALE_REVISION');campaign.status=action==='publish'?'published':'disabled';campaign.revision++;}
      changed();return structuredClone(campaign);
    }
    const name = getFunctionName(ref).split(":")[1];
    let row = rows.find((row) => row.meta.id === args.id);
    if (name === "createDraft" || name === "cloneDraft") {
      const kind = args.kind ?? row!.meta.kind;
      row = structuredClone(rows.find((r) => r.meta.kind === kind)!);
      if (name === 'createDraft' && kind === 'content' && args.personality) row.content = brokeragePersonalityTemplate(args.personality);
      row.meta = {
        ...row.meta,
        id: `fixture-${rows.length}`,
        version: rows.length,
        status: "draft",
        revision: 0,
        ...(name === 'createDraft' && kind === 'content' ? {key:args.key,title:row.content!.npcName} : {}),
      };
      rows.unshift(row);
      changed();
      return { id: row.meta.id, revision: 0 };
    }
    if (row!.meta.revision !== args.expectedRevision)
      throw new Error("BROKERAGE_STALE_REVISION");
    if (name === "saveContent") {
      row!.content = structuredClone(args.content);
      row!.meta.title = args.content.npcName;
    }
    if (name === "saveSettings") row!.settings = structuredClone(args.settings);
    if (name === "publish") {
      if (errorsFor(row!).length) throw new Error("Invalid publication");
      row!.meta.status = "published";
    }
    row!.meta.revision++;
    changed();
    return { revision: row!.meta.revision };
  };
}

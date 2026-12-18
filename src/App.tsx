import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
  type Node,
  type Edge,
  type OnConnect,
  type OnNodesChange,
  type OnEdgesChange,
} from "@xyflow/react";
import andIcon from "./assets/and.svg";
import orIcon from "./assets/or.svg";
import notIcon from "./assets/not.svg";
import nandIcon from "./assets/nand.svg";
import norIcon from "./assets/nor.svg";
import xorIcon from "./assets/xor.svg";
import xnorIcon from "./assets/xnor.svg";
import {
  AndNode,
  OrNode,
  NotNode,
  NandNode,
  NorNode,
  XorNode,
  XnorNode,
} from "./elements/gate-node";
import { InputNode, OutputNode } from "./elements/io-node";
import { ClockNode } from "./elements/clock-node";
import { ComponentNode, type SavedComponent } from "./elements/component-node";
import { DEFAULT_SAVED_COMPONENTS } from "./default-components";
import { simulateCircuitWithComponents } from "./utils/circuit";
import { CircuitContext } from "./context/circuit-context";

const nodeTypes = {
  input: InputNode,
  output: OutputNode,
  clock: ClockNode,
  and: AndNode,
  or: OrNode,
  not: NotNode,
  nand: NandNode,
  nor: NorNode,
  xor: XorNode,
  xnor: XnorNode,
  component: ComponentNode,
};

type ToolbarItem = {
  type: string;
  label: string;
  icon?: string;
  preview?: React.ReactNode;
};

const TOOLBAR_ITEMS: ToolbarItem[] = [
  {
    type: "input",
    label: "INPUT",
    preview: (
      <div className="w-full h-full flex items-center justify-center gap-1.5 pointer-events-none">
        <div className="w-12 h-12 bg-white border-2 border-gray-800 rounded flex items-center justify-center text-xl font-bold text-gray-900">
          IN
        </div>
      </div>
    ),
  },
  {
    type: "output",
    label: "OUTPUT",
    preview: (
      <div className="w-full h-full flex items-center justify-center gap-1.5 pointer-events-none">
        <div className="w-12 h-12 bg-white border-2 border-gray-800 rounded flex items-center justify-center text-xl font-bold text-gray-900">
          OUT
        </div>
      </div>
    ),
  },
  { type: "and", label: "AND", icon: andIcon },
  { type: "or", label: "OR", icon: orIcon },
  { type: "not", label: "NOT", icon: notIcon },
  { type: "nand", label: "NAND", icon: nandIcon },
  { type: "nor", label: "NOR", icon: norIcon },
  { type: "xor", label: "XOR", icon: xorIcon },
  { type: "xnor", label: "XNOR", icon: xnorIcon },
  {
    type: "clock",
    label: "CLK",
    preview: (
      <div className="flex h-12 w-16 items-center justify-center rounded border-2 border-gray-800 bg-white font-mono text-lg font-bold text-gray-900">
        CLK
      </div>
    ),
  },
];

const NODE_DIMENSIONS: Record<string, { width: number; height: number }> = {
  input: { width: 112, height: 48 },
  output: { width: 112, height: 48 },
  clock: { width: 64, height: 48 },
};
const DEFAULT_DIMENSION = { width: 148.5, height: 108 };
const COMPONENT_DIMENSION = { width: 132, height: 132 };
const WORKSPACE_STORAGE_KEY = "circuit-workspace-pages";
const COMPONENT_ORDER_DRAG_TYPE = "application/x-circuit-component-order";

const initialSimulation = simulateCircuitWithComponents([], []);

type PersistedWorkspace = {
  nodes: Node[];
  edges: Edge[];
  rootNodes: Node[];
  rootEdges: Edge[];
  activePageId: string | null;
  savedComponents: SavedComponent[];
};

function clearNodeRuntimeState(nodes: Node[]): Node[] {
  return nodes.map((node) => {
    const data = { ...node.data };
    delete data.value;
    delete data.isOscillating;
    if (data.component && typeof data.component === "object") {
      data.component = clearComponentRuntimeState(
        data.component as SavedComponent
      );
    }
    return { ...node, data, selected: false, dragging: false };
  });
}

function clearComponentRuntimeState(component: SavedComponent): SavedComponent {
  const cleaned: SavedComponent = {
    ...component,
    nodes: clearNodeRuntimeState(component.nodes),
    edges: component.edges.map((edge) => {
      const cleanEdge = { ...edge };
      delete cleanEdge.style;
      delete cleanEdge.className;
      return cleanEdge;
    }),
  };
  delete cleaned.lastOutputs;
  return cleaned;
}

function clearEdgeRuntimeState(edges: Edge[]): Edge[] {
  return edges.map((edge) => {
    const cleanEdge = { ...edge };
    delete cleanEdge.style;
    delete cleanEdge.className;
    return cleanEdge;
  });
}

function loadWorkspace(): PersistedWorkspace {
  const emptyWorkspace = {
    nodes: initialSimulation.nodes,
    edges: initialSimulation.edges,
    rootNodes: initialSimulation.nodes,
    rootEdges: initialSimulation.edges,
    activePageId: null,
    savedComponents: DEFAULT_SAVED_COMPONENTS,
  };
  try {
    const storedWorkspace = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (storedWorkspace) {
      const parsed = JSON.parse(storedWorkspace) as Partial<PersistedWorkspace>;
      return {
        nodes: Array.isArray(parsed.nodes)
          ? clearNodeRuntimeState(parsed.nodes)
          : emptyWorkspace.nodes,
        edges: Array.isArray(parsed.edges)
          ? clearEdgeRuntimeState(parsed.edges)
          : emptyWorkspace.edges,
        rootNodes: Array.isArray(parsed.rootNodes)
          ? clearNodeRuntimeState(parsed.rootNodes)
          : emptyWorkspace.rootNodes,
        rootEdges: Array.isArray(parsed.rootEdges)
          ? clearEdgeRuntimeState(parsed.rootEdges)
          : emptyWorkspace.rootEdges,
        activePageId:
          typeof parsed.activePageId === "string" ? parsed.activePageId : null,
        savedComponents: Array.isArray(parsed.savedComponents)
          ? parsed.savedComponents.map((component) =>
              clearComponentRuntimeState(component)
            )
          : emptyWorkspace.savedComponents,
      };
    }

    return emptyWorkspace;
  } catch {
    return emptyWorkspace;
  }
}

const initialWorkspace = loadWorkspace();

function getConnectedCircuit(seedNodeId: string, nodes: Node[], edges: Edge[]) {
  const nodeIds = new Set([seedNodeId]);
  const nodeIdQueue = [seedNodeId];
  while (nodeIdQueue.length > 0) {
    const currentId = nodeIdQueue.shift()!;
    for (const edge of edges) {
      const neighborId =
        edge.source === currentId
          ? edge.target
          : edge.target === currentId
            ? edge.source
            : undefined;
      if (neighborId && !nodeIds.has(neighborId)) {
        nodeIds.add(neighborId);
        nodeIdQueue.push(neighborId);
      }
    }
  }

  return {
    nodes: nodes.filter((node) => nodeIds.has(node.id)),
    edges: edges.filter(
      (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target)
    ),
  };
}

function createComponentSnapshot(
  id: string,
  name: string,
  seedNodeId: string,
  nodes: Node[],
  edges: Edge[]
): SavedComponent {
  const circuit = getConnectedCircuit(seedNodeId, nodes, edges);
  const minX = Math.min(...circuit.nodes.map((node) => node.position.x));
  const minY = Math.min(...circuit.nodes.map((node) => node.position.y));
  return {
    id,
    name,
    nodes: circuit.nodes.map((node) => ({
      ...node,
      selected: false,
      data: { ...node.data, value: false, isOscillating: false },
      position: { x: node.position.x - minX, y: node.position.y - minY },
    })),
    edges: circuit.edges.map((edge) => ({
      ...edge,
      style: undefined,
      className: undefined,
    })),
    inputs: circuit.nodes
      .filter((node) => node.type === "input" || node.type === "clock")
      .map((node) => ({
        id: node.id,
        label: String(node.type === "clock" ? "CLK" : node.data?.label || "IN"),
      })),
    outputs: circuit.nodes
      .filter((node) => node.type === "output")
      .map((node) => ({
        id: node.id,
        label: String(node.data?.label || "OUT"),
      })),
  };
}

function updateComponentPage(
  component: SavedComponent,
  nodes: Node[],
  edges: Edge[]
): SavedComponent {
  const normalizedEdges = edges.map((edge) => ({
    ...edge,
    style: undefined,
    className: undefined,
  }));
  return {
    ...component,
    nodes: nodes.map((node) => ({
      ...node,
      selected: false,
      dragging: false,
      data: { ...node.data, value: false, isOscillating: false },
    })),
    edges: normalizedEdges,
    inputs: nodes
      .filter((node) => node.type === "input" || node.type === "clock")
      .map((node) => ({
        id: node.id,
        label: String(node.type === "clock" ? "CLK" : node.data?.label || "IN"),
      })),
    outputs: nodes
      .filter((node) => node.type === "output")
      .map((node) => ({
        id: node.id,
        label: String(node.data?.label || "OUT"),
      })),
  };
}

function attachLatestComponents(
  nodes: Node[],
  components: SavedComponent[]
): Node[] {
  const componentsById = new Map(
    components.map((component) => [component.id, component])
  );
  return nodes.map((node) => {
    if (node.type !== "component") return node;
    const existing = node.data?.component as SavedComponent | undefined;
    const latest = existing ? componentsById.get(existing.id) : undefined;
    return latest && latest !== existing
      ? { ...node, data: { ...node.data, component: latest } }
      : node;
  });
}

function removeInvalidComponentEdges(edges: Edge[], nodes: Node[]): Edge[] {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  return edges.filter((edge) => {
    const source = nodesById.get(edge.source);
    if (source?.type === "component") {
      const component = source.data?.component as SavedComponent | undefined;
      const outputId = edge.sourceHandle?.startsWith("output:")
        ? edge.sourceHandle.slice("output:".length)
        : "";
      if (!component?.outputs.some((port) => port.id === outputId))
        return false;
    }

    const target = nodesById.get(edge.target);
    if (target?.type === "component") {
      const component = target.data?.component as SavedComponent | undefined;
      const inputId = edge.targetHandle?.startsWith("input:")
        ? edge.targetHandle.slice("input:".length)
        : "";
      if (!component?.inputs.some((port) => port.id === inputId)) return false;
    }
    return true;
  });
}

const allInitialNodes = [
  ...initialWorkspace.nodes,
  ...initialWorkspace.rootNodes,
  ...initialWorkspace.savedComponents.flatMap((component) => component.nodes),
];

let idCounter = allInitialNodes.reduce((max, node) => {
  const match = node.id.match(/_(\d+)$/);
  return match ? Math.max(max, Number(match[1])) : max;
}, 0);

function CircuitFlow() {
  const initialActivePageId = initialWorkspace.savedComponents.some(
    (component) => component.id === initialWorkspace.activePageId
  )
    ? initialWorkspace.activePageId
    : null;
  const [activePageId, setActivePageId] = useState<string | null>(
    initialActivePageId
  );
  const [rootGraph, setRootGraph] = useState({
    nodes: initialWorkspace.rootNodes,
    edges: initialWorkspace.rootEdges,
    lastOutputs: [] as [string, boolean][],
  });
  const [nodes, setNodes] = useState<Node[]>(
    initialActivePageId ? initialWorkspace.nodes : initialWorkspace.rootNodes
  );
  const [edges, setEdges] = useState<Edge[]>(
    initialActivePageId ? initialWorkspace.edges : initialWorkspace.rootEdges
  );
  const [savedComponents, setSavedComponents] = useState<SavedComponent[]>(
    initialWorkspace.savedComponents
  );
  const liveSavedComponents = useMemo(
    () =>
      savedComponents.map((component) => {
        if (component.id !== activePageId) return component;
        const snapshot = updateComponentPage(component, nodes, edges);
        return JSON.stringify(snapshot) === JSON.stringify(component)
          ? component
          : snapshot;
      }),
    [activePageId, edges, nodes, savedComponents]
  );
  const renderedNodes = useMemo(
    () => attachLatestComponents(nodes, liveSavedComponents),
    [liveSavedComponents, nodes]
  );
  const liveEdges = useMemo(
    () => removeInvalidComponentEdges(edges, renderedNodes),
    [edges, renderedNodes]
  );
  const isEmptyWorkspace =
    activePageId === null &&
    renderedNodes.length === 0 &&
    liveEdges.length === 0;
  const hasRootCircuit =
    rootGraph.nodes.length > 0 || rootGraph.edges.length > 0;
  const [componentMenu, setComponentMenu] = useState<{
    x: number;
    y: number;
    componentId: string;
  } | null>(null);
  const [componentDropTarget, setComponentDropTarget] = useState<{
    id: string;
    side: "before" | "after";
  } | null>(null);
  const [elementMenu, setElementMenu] = useState<{
    x: number;
    y: number;
    targetType: "node" | "edge";
    id: string;
  } | null>(null);
  const [clockHzDraft, setClockHzDraft] = useState("1");
  const lastOutputsRef = useRef<Map<string, boolean>>(new Map());
  const { deleteElements, screenToFlowPosition } = useReactFlow();
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);

  useEffect(() => {
    nodesRef.current = renderedNodes;
  }, [renderedNodes]);

  useEffect(() => {
    edgesRef.current = liveEdges;
  }, [liveEdges]);

  useEffect(() => {
    const workspace: PersistedWorkspace = {
      nodes: clearNodeRuntimeState(renderedNodes),
      edges: clearEdgeRuntimeState(liveEdges),
      rootNodes: clearNodeRuntimeState(
        activePageId === null ? renderedNodes : rootGraph.nodes
      ),
      rootEdges: clearEdgeRuntimeState(
        activePageId === null ? liveEdges : rootGraph.edges
      ),
      activePageId,
      savedComponents: liveSavedComponents.map(clearComponentRuntimeState),
    };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
  }, [activePageId, liveEdges, liveSavedComponents, renderedNodes, rootGraph]);

  const clockConfigKey = JSON.stringify(
    nodes
      .filter((node) => node.type === "clock")
      .map((node) => ({
        id: node.id,
        hz: Math.max(0.1, Number(node.data?.hz) || 1),
      }))
  );

  const saveConnectedComponent = useCallback(
    (seedNodeId: string) => {
      const connectedCircuit = getConnectedCircuit(
        seedNodeId,
        renderedNodes,
        liveEdges
      );
      if (connectedCircuit.nodes.length === 0) return;

      setElementMenu(null);
      const name = window.prompt("コンポーネント名を入力", "My Circuit");
      if (!name?.trim()) return;

      const component = createComponentSnapshot(
        `component_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name.trim(),
        seedNodeId,
        renderedNodes,
        liveEdges
      );
      setSavedComponents((current) => [...current, component]);
      setElementMenu(null);
    },
    [liveEdges, renderedNodes]
  );

  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault();
      if (node.type === "clock") {
        setClockHzDraft(String(Math.max(0.1, Number(node.data?.hz) || 1)));
      }
      setElementMenu({
        x: event.clientX,
        y: event.clientY,
        targetType: "node",
        id: node.id,
      });
    },
    []
  );

  const onEdgeContextMenu = useCallback(
    (event: React.MouseEvent, edge: Edge) => {
      event.preventDefault();
      setElementMenu({
        x: event.clientX,
        y: event.clientY,
        targetType: "edge",
        id: edge.id,
      });
    },
    []
  );

  const toggleInputValues = useCallback((ids: string[]) => {
    const idsToToggle = new Set(ids);
    const currentNodes = nodesRef.current;
    const updatedNodes = currentNodes.map((node) =>
      idsToToggle.has(node.id) &&
      (node.type === "input" || node.type === "clock")
        ? { ...node, data: { ...node.data, value: !node.data?.value } }
        : node
    );
    if (updatedNodes.every((node, index) => node === currentNodes[index]))
      return;
    const result = simulateCircuitWithComponents(
      updatedNodes,
      edgesRef.current,
      lastOutputsRef.current
    );
    lastOutputsRef.current = result.outputs;
    nodesRef.current = result.nodes;
    edgesRef.current = result.edges;
    setNodes(result.nodes);
    setEdges(result.edges);
  }, []);

  const toggleInputValue = useCallback(
    (id: string) => toggleInputValues([id]),
    [toggleInputValues]
  );

  useEffect(() => {
    const clocks = JSON.parse(clockConfigKey) as { id: string; hz: number }[];
    if (clocks.length === 0) return;

    const clockSchedule = clocks.map(({ id, hz }) => {
      const period = 500 / hz;
      return { id, period, nextToggleAt: performance.now() + period };
    });

    let timer: number;
    const runClockScheduler = () => {
      const now = performance.now();
      const dueNodeIds: string[] = [];
      let nextDelay = Number.POSITIVE_INFINITY;

      for (const clock of clockSchedule) {
        if (now >= clock.nextToggleAt) {
          const elapsedPeriods =
            Math.floor((now - clock.nextToggleAt) / clock.period) + 1;
          if (elapsedPeriods % 2 === 1) dueNodeIds.push(clock.id);
          clock.nextToggleAt += elapsedPeriods * clock.period;
        }
        nextDelay = Math.min(nextDelay, clock.nextToggleAt - now);
      }

      if (dueNodeIds.length > 0) toggleInputValues(dueNodeIds);
      timer = window.setTimeout(runClockScheduler, Math.max(1, nextDelay));
    };

    timer = window.setTimeout(runClockScheduler, 1);
    return () => window.clearTimeout(timer);
  }, [clockConfigKey, toggleInputValues]);

  const DeleteComponent = useCallback(
    (componentId: string) => {
      const remaining = liveSavedComponents.filter(
        (component) => component.id !== componentId
      );
      setSavedComponents(remaining);
      if (activePageId === componentId) {
        const result = simulateCircuitWithComponents(
          rootGraph.nodes,
          rootGraph.edges,
          new Map(rootGraph.lastOutputs)
        );
        lastOutputsRef.current = result.outputs;
        nodesRef.current = result.nodes;
        edgesRef.current = result.edges;
        setNodes(result.nodes);
        setEdges(result.edges);
        setActivePageId(null);
      }
      setComponentMenu(null);
    },
    [activePageId, liveSavedComponents, rootGraph]
  );

  const renameComponent = useCallback((componentId: string, name: string) => {
    setSavedComponents((current) =>
      current.map((component) =>
        component.id === componentId ? { ...component, name } : component
      )
    );
  }, []);

  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      setNodes((nodesSnapshot) => {
        const nextNodes = applyNodeChanges(changes, nodesSnapshot);
        const removedNodeIds = new Set(
          changes
            .filter((change) => change.type === "remove")
            .map((change) => change.id)
        );
        if (removedNodeIds.size > 0) {
          const remainingEdges = liveEdges.filter(
            (edge) =>
              !removedNodeIds.has(edge.source) &&
              !removedNodeIds.has(edge.target)
          );
          const result = simulateCircuitWithComponents(
            attachLatestComponents(nextNodes, liveSavedComponents),
            remainingEdges,
            lastOutputsRef.current
          );
          lastOutputsRef.current = result.outputs;
          setEdges(result.edges);
          return result.nodes;
        }
        return nextNodes;
      });
    },
    [liveEdges, liveSavedComponents]
  );

  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => {
      const nextEdges = applyEdgeChanges(changes, liveEdges);
      if (changes.some((change) => change.type === "remove")) {
        const result = simulateCircuitWithComponents(
          renderedNodes,
          nextEdges,
          lastOutputsRef.current
        );
        lastOutputsRef.current = result.outputs;
        nodesRef.current = result.nodes;
        edgesRef.current = result.edges;
        setNodes(result.nodes);
        setEdges(result.edges);
        return;
      }
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
    },
    [liveEdges, renderedNodes]
  );

  const onConnect: OnConnect = useCallback(
    (params) => {
      const nextEdges = addEdge(params, liveEdges);
      const result = simulateCircuitWithComponents(
        renderedNodes,
        nextEdges,
        lastOutputsRef.current
      );
      lastOutputsRef.current = result.outputs;
      nodesRef.current = result.nodes;
      edgesRef.current = result.edges;
      setNodes(result.nodes);
      setEdges(result.edges);
    },
    [liveEdges, renderedNodes]
  );

  const onDragStart = (event: React.DragEvent, type: string) => {
    event.dataTransfer.setData("application/reactflow", type);
    event.dataTransfer.setData("text/plain", type);
    event.dataTransfer.effectAllowed = "move";
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const type =
        event.dataTransfer.getData("application/reactflow") ||
        event.dataTransfer.getData("text/plain");

      if (!type) {
        return;
      }

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const savedComponent = type.startsWith("component:")
        ? liveSavedComponents.find(
            (component) => component.id === type.slice("component:".length)
          )
        : undefined;
      if (savedComponent && savedComponent.id === activePageId) return;
      const nodeType = savedComponent ? "component" : type;
      if (!savedComponent && !(type in nodeTypes)) return;
      const dim = savedComponent
        ? COMPONENT_DIMENSION
        : (NODE_DIMENSIONS[nodeType] ?? DEFAULT_DIMENSION);

      const newNode: Node = {
        id: `${nodeType}_${++idCounter}`,
        type: nodeType,
        position: {
          x: position.x - dim.width / 2,
          y: position.y - dim.height / 2,
        },
        data: savedComponent
          ? { value: false, component: savedComponent }
          : nodeType === "clock"
            ? { value: false, hz: 1 }
            : { value: false },
      };

      const nextNodes = renderedNodes.concat(newNode);
      const result = simulateCircuitWithComponents(
        nextNodes,
        liveEdges,
        lastOutputsRef.current
      );
      lastOutputsRef.current = result.outputs;
      nodesRef.current = result.nodes;
      edgesRef.current = result.edges;
      setNodes(result.nodes);
      setEdges(result.edges);
    },
    [
      activePageId,
      renderedNodes,
      liveEdges,
      liveSavedComponents,
      screenToFlowPosition,
    ]
  );

  const openPage = useCallback(
    (pageId: string | null) => {
      if (pageId === activePageId) return;

      const currentOutputs = Array.from(lastOutputsRef.current.entries());
      let nextComponents = liveSavedComponents.map((component) =>
        component.id === activePageId
          ? { ...component, lastOutputs: currentOutputs }
          : component
      );

      if (activePageId === null) {
        setRootGraph({
          nodes: renderedNodes,
          edges: liveEdges,
          lastOutputs: currentOutputs,
        });
      } else {
        setSavedComponents(nextComponents);
      }

      let targetNodes: Node[];
      let targetEdges: Edge[];
      let targetOutputs: [string, boolean][];
      if (pageId === null) {
        targetNodes = rootGraph.nodes;
        targetEdges = rootGraph.edges;
        targetOutputs = rootGraph.lastOutputs;
      } else {
        const page = nextComponents.find(
          (component) => component.id === pageId
        );
        targetNodes = page?.nodes ?? [];
        targetEdges = page?.edges ?? [];
        targetOutputs = page?.lastOutputs ?? [];
      }

      const targetRenderedNodes = attachLatestComponents(
        targetNodes,
        nextComponents
      );
      const validEdges = removeInvalidComponentEdges(
        targetEdges,
        targetRenderedNodes
      );
      const result = simulateCircuitWithComponents(
        targetRenderedNodes,
        validEdges,
        new Map(targetOutputs)
      );
      if (pageId === null) {
        setRootGraph({
          nodes: result.nodes,
          edges: result.edges,
          lastOutputs: Array.from(result.outputs.entries()),
        });
      } else {
        nextComponents = nextComponents.map((component) =>
          component.id === pageId
            ? {
                ...component,
                nodes: result.nodes,
                edges: result.edges,
                lastOutputs: Array.from(result.outputs.entries()),
              }
            : component
        );
      }
      lastOutputsRef.current = result.outputs;
      nodesRef.current = result.nodes;
      edgesRef.current = result.edges;
      setNodes(result.nodes);
      setEdges(result.edges);
      setSavedComponents(nextComponents);
      setActivePageId(pageId);
      setComponentMenu(null);
      setElementMenu(null);
    },
    [activePageId, liveEdges, liveSavedComponents, renderedNodes, rootGraph]
  );

  const createNewComponent = useCallback(() => {
    const currentOutputs = Array.from(lastOutputsRef.current.entries());
    let nextComponents = liveSavedComponents.map((component) =>
      component.id === activePageId
        ? { ...component, lastOutputs: currentOutputs }
        : component
    );
    if (activePageId === null) {
      setRootGraph({
        nodes: renderedNodes,
        edges: liveEdges,
        lastOutputs: currentOutputs,
      });
    }

    const component: SavedComponent = {
      id: `component_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: "新規コンポーネント",
      nodes: [],
      edges: [],
      inputs: [],
      outputs: [],
      lastOutputs: [],
    };
    nextComponents = [...nextComponents, component];
    setSavedComponents(nextComponents);
    setNodes([]);
    setEdges([]);
    nodesRef.current = [];
    edgesRef.current = [];
    lastOutputsRef.current = new Map();
    setActivePageId(component.id);
    setComponentMenu(null);
    setElementMenu(null);
  }, [activePageId, liveEdges, liveSavedComponents, renderedNodes]);

  return (
    <CircuitContext.Provider value={{ toggleInputValue }}>
      <div className="flex h-screen w-full overflow-hidden bg-white">
        <aside className="flex w-60 shrink-0 flex-col border-r border-gray-300 bg-gray-50">
          <div className="flex-1 overflow-y-auto">
            {hasRootCircuit && (
              <button
                type="button"
                className={`flex w-full items-center rounded text-left text-sm hover:bg-gray-200 ${activePageId === null ? "bg-gray-200 font-semibold" : "text-gray-700"}`}
                onClick={() => openPage(null)}
              >
                回路
              </button>
            )}
            {liveSavedComponents.map((component) => (
              <div
                key={component.id}
                className={`relative mb-1 flex items-center rounded hover:bg-gray-200 ${activePageId === component.id ? "bg-gray-200" : ""} ${componentDropTarget?.id === component.id && componentDropTarget.side === "before" ? "before:absolute before:inset-x-0 before:top-0 before:border-t-2 before:border-indigo-500" : ""} ${componentDropTarget?.id === component.id && componentDropTarget.side === "after" ? "after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-indigo-500" : ""}`}
                onDragOver={(event) => {
                  if (
                    !event.dataTransfer.types.includes(
                      COMPONENT_ORDER_DRAG_TYPE
                    )
                  )
                    return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const side =
                    event.clientY < bounds.top + bounds.height / 2
                      ? "before"
                      : "after";
                  setComponentDropTarget((current) =>
                    current?.id === component.id && current.side === side
                      ? current
                      : { id: component.id, side }
                  );
                }}
                onDrop={(event) => {
                  const draggedId = event.dataTransfer.getData(
                    COMPONENT_ORDER_DRAG_TYPE
                  );
                  if (!draggedId) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const insertAfter =
                    event.clientY >= bounds.top + bounds.height / 2;
                  setSavedComponents((current) => {
                    const fromIndex = current.findIndex(
                      (item) => item.id === draggedId
                    );
                    const targetIndex = current.findIndex(
                      (item) => item.id === component.id
                    );
                    if (
                      fromIndex < 0 ||
                      targetIndex < 0 ||
                      fromIndex === targetIndex
                    )
                      return current;
                    const next = [...current];
                    const [moved] = next.splice(fromIndex, 1);
                    let insertIndex = targetIndex + (insertAfter ? 1 : 0);
                    if (fromIndex < insertIndex) insertIndex -= 1;
                    next.splice(insertIndex, 0, moved);
                    return next;
                  });
                  setComponentDropTarget(null);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setComponentMenu({
                    x: event.clientX,
                    y: event.clientY,
                    componentId: component.id,
                  });
                }}
              >
                <input
                  aria-label={`${component.name} の名前`}
                  className="nodrag min-w-0 flex-2 rounded bg-transparent px-2 py-2 text-left text-sm text-gray-700 outline-none focus:bg-white focus:ring-1 focus:ring-indigo-400"
                  value={component.name}
                  onChange={(event) =>
                    renameComponent(component.id, event.target.value)
                  }
                  onClick={() => openPage(component.id)}
                  title={
                    activePageId === component.id
                      ? "編集中"
                      : "クリックで開く・名前を編集"
                  }
                />
                <button
                  type="button"
                  aria-label={`${component.name} をドラッグして配置または並び替え`}
                  className="nodrag flex-1 cursor-grab px-2 py-5 text-gray-500 hover:text-gray-800 active:cursor-grabbing"
                  draggable
                  title="ドラッグしてキャンバスに配置、または一覧内で並び替え"
                  onClick={() => openPage(component.id)}
                  onDragStart={(event) => {
                    const row = event.currentTarget.parentElement;
                    if (row) {
                      const bounds = row.getBoundingClientRect();
                      event.dataTransfer.setDragImage(
                        row,
                        event.clientX - bounds.left,
                        event.clientY - bounds.top
                      );
                    }
                    onDragStart(event, `component:${component.id}`);
                    event.dataTransfer.setData(
                      COMPONENT_ORDER_DRAG_TYPE,
                      component.id
                    );
                  }}
                  onDragEnd={() => setComponentDropTarget(null)}
                ></button>
              </div>
            ))}
          </div>
          <div className="p-3">
            <button
              type="button"
              className="w-full rounded border border-gray-300 bg-indigo-400 px-3 py-2 text-sm text-white hover:bg-indigo-500"
              onClick={createNewComponent}
            >
              新しいコンポーネント
            </button>
          </div>
          {componentMenu && (
            <div
              className="fixed z-[1000] min-w-48 rounded border border-gray-300 bg-white py-1 shadow-lg"
              style={{ left: componentMenu.x, top: componentMenu.y }}
              onContextMenu={(event) => event.preventDefault()}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100"
                onClick={() => DeleteComponent(componentMenu.componentId)}
              >
                削除
              </button>
            </div>
          )}
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          {!isEmptyWorkspace && (
            <div className="flex h-[10vh] shrink-0 items-center gap-4 overflow-x-auto border-b border-gray-300 bg-gray-200 px-4">
              {TOOLBAR_ITEMS.map((item) => (
                <div
                  key={item.type}
                  title={item.label}
                  className="inline-flex h-[8vh] w-[10vh] shrink-0 cursor-grab flex-col items-center justify-center rounded p-2 transition-colors hover:bg-gray-300 active:cursor-grabbing"
                  draggable
                  onDragStart={(e) => onDragStart(e, item.type)}
                >
                  {item.icon ? (
                    <img
                      src={item.icon}
                      alt={item.label}
                      className="w-full h-full object-contain pointer-events-none"
                      draggable={false}
                    />
                  ) : (
                    item.preview
                  )}
                </div>
              ))}
            </div>
          )}
          {isEmptyWorkspace ? (
            <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-gray-500">
              回路が開かれていません
            </div>
          ) : (
            <div
              className="relative min-h-0 flex-1"
              onDragOver={onDragOver}
              onDrop={onDrop}
            >
              <ReactFlow
                nodeTypes={nodeTypes}
                nodes={renderedNodes}
                edges={liveEdges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeContextMenu={onNodeContextMenu}
                onEdgeContextMenu={onEdgeContextMenu}
                onPaneClick={() => {
                  setElementMenu(null);
                  setComponentMenu(null);
                }}
                fitView
                fitViewOptions={{ padding: 0.2 }}
              ></ReactFlow>
              {elementMenu && (
                <div
                  className="fixed z-[1000] min-w-48 rounded border border-gray-300 bg-white py-1 shadow-lg"
                  style={{ left: elementMenu.x, top: elementMenu.y }}
                  onContextMenu={(event) => event.preventDefault()}
                  onClick={(event) => event.stopPropagation()}
                >
                  {elementMenu.targetType === "node" &&
                    renderedNodes.find(
                      (node) =>
                        node.id === elementMenu.id && node.type === "clock"
                    ) && (
                      <form
                        className="border-b border-gray-200 px-3 py-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const hz = Number(clockHzDraft);
                          if (!Number.isFinite(hz) || hz <= 0) return;
                          setNodes((currentNodes) =>
                            currentNodes.map((node) =>
                              node.id === elementMenu.id
                                ? {
                                    ...node,
                                    data: {
                                      ...node.data,
                                      hz: Math.min(100, Math.max(0.1, hz)),
                                    },
                                  }
                                : node
                            )
                          );
                          setElementMenu(null);
                        }}
                      >
                        <label className="mb-1 block text-xs font-medium text-gray-700">
                          周波数 (Hz)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min="0.1"
                            max="100"
                            step="0.1"
                            value={clockHzDraft}
                            onChange={(event) =>
                              setClockHzDraft(event.target.value)
                            }
                            className="nodrag w-24 rounded border border-gray-300 px-2 py-1 text-sm"
                          />
                          <button
                            type="submit"
                            className="rounded bg-gray-800 px-2 py-1 text-xs text-white hover:bg-gray-700"
                          >
                            OK
                          </button>
                        </div>
                      </form>
                    )}
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100"
                    onClick={() => {
                      // react flowの画面内から、選択したノードまたはエッジのみ削除
                      deleteElements({
                        nodes:
                          elementMenu.targetType === "node"
                            ? renderedNodes.filter(
                                (node) => node.id === elementMenu.id
                              )
                            : [],
                        edges:
                          elementMenu.targetType === "edge"
                            ? liveEdges.filter(
                                (edge) => edge.id === elementMenu.id
                              )
                            : [],
                      });
                      setElementMenu(null);
                    }}
                  >
                    削除
                  </button>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100"
                    onClick={() =>
                      saveConnectedComponent(
                        elementMenu.targetType === "node"
                          ? elementMenu.id
                          : (liveEdges.find(
                              (edge) => edge.id === elementMenu.id
                            )?.source as string)
                      )
                    }
                  >
                    コンポーネントとして追加
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </CircuitContext.Provider>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <CircuitFlow />
    </ReactFlowProvider>
  );
}

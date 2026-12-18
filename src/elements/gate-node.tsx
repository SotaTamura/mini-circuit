import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  Handle,
  Position,
  useUpdateNodeInternals,
  type NodeProps,
} from "@xyflow/react";
import andIcon from "../assets/and.svg";
import orIcon from "../assets/or.svg";
import notIcon from "../assets/not.svg";
import nandIcon from "../assets/nand.svg";
import norIcon from "../assets/nor.svg";
import xorIcon from "../assets/xor.svg";
import xnorIcon from "../assets/xnor.svg";

type GateNodeProps = {
  id: string;
  icon: string;
  curvedInput?: boolean;
};

export default function GateNode({ id, icon, curvedInput = false }: GateNodeProps) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLImageElement>(null);
  const [iconOffset, setIconOffset] = useState(0);
  const updateNodeInternals = useUpdateNodeInternals();

  const measureIcon = useCallback(() => {
    const node = nodeRef.current;
    const symbol = iconRef.current;
    if (!node || !symbol || symbol.clientWidth === 0) return;
    const nextOffset = (node.clientWidth - symbol.clientWidth) / 2;
    setIconOffset((current) =>
      Math.abs(current - nextOffset) < 0.5 ? current : nextOffset,
    );
  }, []);

  useLayoutEffect(() => {
    measureIcon();
    const observer = new ResizeObserver(measureIcon);
    if (nodeRef.current) observer.observe(nodeRef.current);
    if (iconRef.current) observer.observe(iconRef.current);
    return () => observer.disconnect();
  }, [icon, measureIcon]);

  useLayoutEffect(() => {
    updateNodeInternals(id);
  }, [id, iconOffset, updateNodeInternals]);

  return (
    <div
      ref={nodeRef}
      className="relative flex h-[72px] w-[95px] items-center justify-center text-[#1f2937]"
    >
      <Handle
        type="target"
        position={Position.Left}
        id="input"
        style={{
          left: iconOffset + (curvedInput ? 12 : 0),
          top: "50%",
        }}
      />
      <img
        ref={iconRef}
        className="pointer-events-none block h-[54.5px] w-auto"
        src={icon}
        alt=""
        draggable={false}
        onLoad={measureIcon}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="output"
        style={{ right: iconOffset }}
      />
    </div>
  );
}

export function AndNode(props: NodeProps) {
  return <GateNode id={props.id} icon={andIcon} />;
}
export function OrNode(props: NodeProps) {
  return <GateNode id={props.id} icon={orIcon} curvedInput />;
}
export function NotNode(props: NodeProps) {
  return <GateNode id={props.id} icon={notIcon} />;
}
export function NandNode(props: NodeProps) {
  return <GateNode id={props.id} icon={nandIcon} />;
}
export function NorNode(props: NodeProps) {
  return <GateNode id={props.id} icon={norIcon} curvedInput />;
}
export function XorNode(props: NodeProps) {
  return <GateNode id={props.id} icon={xorIcon} curvedInput />;
}
export function XnorNode(props: NodeProps) {
  return <GateNode id={props.id} icon={xnorIcon} curvedInput />;
}

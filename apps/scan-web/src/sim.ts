// Người giả lập nằm trong measure-core để dùng chung cho test và demo.
import { synthetic } from '@fitsize/measure-core';

export const SimPerson = synthetic.SimPerson;
export type SimPerson = InstanceType<typeof synthetic.SimPerson>;

export const suite = {
  version: 1,
  cases: [
    {
      id: 'list',
      tool: 'list_catalog',
      arguments: {},
      expect: {
        isError: false,
        checks: [
          { path: '/structuredContent/devices', length: 2 },
          { path: '/structuredContent/devices/0/id', type: 'string' },
          { path: '/content/0/type', equals: 'text' },
        ],
      },
    },
    {
      id: 'shortlist',
      tool: 'recommend_devices',
      arguments: { requirements: ['microphone'] },
      expect: {
        isError: false,
        checks: [
          { path: '/structuredContent/exact', equals: 1 },
          { path: '/structuredContent/matches/0/id', equals: 'orbit' },
        ],
      },
    },
    {
      id: 'duplicate',
      tool: 'compare_devices',
      arguments: { requirements: ['input', 'input'] },
      expect: {
        isError: true,
        checks: [
          { path: '/content/0/text', contains: 'Duplicate' },
          { path: '/structuredContent', absent: true },
        ],
      },
    },
  ],
};

export const responses = {
  list: {
    content: [{ type: 'text', text: 'Two devices.' }],
    structuredContent: { devices: [{ id: 'orbit' }, { id: 'nova' }] },
  },
  shortlist: {
    content: [{ type: 'text', text: 'One match.' }],
    structuredContent: { exact: 1, matches: [{ id: 'orbit' }] },
  },
  duplicate: { isError: true, content: [{ type: 'text', text: 'Duplicate requirement.' }] },
};

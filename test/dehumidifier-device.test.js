const assert = require('node:assert/strict');
const test = require('node:test');

const DehumidifierDevice = require('../lib/modules/dehumidifier/DehumidifierDevice.js');
const DehumidifierAccessory = require('../lib/modules/dehumidifier/DehumidifierAccessory.js');
const MiotDevice = require('../lib/protocol/MiotDevice.js');

const noopLogger = {
  info() {}, warn() {}, error() {}, debug() {}, deepDebug() {}, table() {}
};

function addProperty(device, name, spec) {
  device.addPropertyByString(name, JSON.stringify(spec));
  return device.getProperty(name);
}

function createDehumidifier({ compressorStatus = false, withModes = false, withFanLevel = false, withFault = false } = {}) {
  const miotDevice = new MiotDevice('192.168.0.10', 'token', 'device-id', 'test.derh.v1', 'Test dehumidifier', noopLogger);
  const on = addProperty(miotDevice, 'dehumidifier:on', {
    siid: 2, piid: 1, type: 'urn:miot-spec-v2:property:on:00000006:test:1', description: 'On', format: 'bool', access: ['read', 'write']
  });
  const targetHumidity = addProperty(miotDevice, 'dehumidifier:target-humidity', {
    siid: 2, piid: 5, type: 'urn:miot-spec-v2:property:target-humidity:00000022:test:1', description: 'Target humidity', format: 'uint8', access: ['read', 'write'], valueRange: [40, 70, 1]
  });
  const relativeHumidity = addProperty(miotDevice, 'environment:relative-humidity', {
    siid: 3, piid: 1, type: 'urn:miot-spec-v2:property:relative-humidity:0000000C:test:1', description: 'Relative humidity', format: 'uint8', access: ['read'], valueRange: [0, 100, 1]
  });
  let compressor = null;
  if (compressorStatus) {
    compressor = addProperty(miotDevice, 'vendor-state:running-now', {
      siid: 7, piid: 1, type: 'urn:vendor-spec:property:compressor-status:00000001:test:1', description: 'Compressor status', format: 'bool', access: ['read']
    });
  }
  let mode = null;
  if (withModes) {
    mode = addProperty(miotDevice, 'dehumidifier:mode', {
      siid: 2,
      piid: 3,
      type: 'urn:miot-spec-v2:property:mode:00000008:test:1',
      description: 'Mode',
      format: 'uint8',
      access: ['read', 'write', 'notify'],
      valueList: [
        { value: 0, description: 'Smart' },
        { value: 1, description: 'Sleep' },
        { value: 2, description: 'Clothes Drying' }
      ]
    });
  }
  let fanLevel = null;
  if (withFanLevel) {
    fanLevel = addProperty(miotDevice, 'dehumidifier:fan-level', {
      siid: 2,
      piid: 4,
      type: 'urn:miot-spec-v2:property:fan-level:00000016:test:1',
      description: 'Fan Level',
      format: 'uint8',
      access: ['read', 'write'],
      valueList: [
        { value: 1, description: 'Level1' },
        { value: 2, description: 'Level2' },
        { value: 3, description: 'Level3' }
      ]
    });
  }
  let fault = null;
  if (withFault) {
    fault = addProperty(miotDevice, 'dehumidifier:fault', {
      siid: 2,
      piid: 2,
      type: 'urn:miot-spec-v2:property:fault:00000009:test:1',
      description: 'Device Fault',
      format: 'uint8',
      access: ['read', 'notify'],
      valueList: [
        { value: 0, description: 'No Faults' },
        { value: 1, description: 'Water Full' }
      ]
    });
  }

  return {
    device: new DehumidifierDevice(miotDevice, 'Test dehumidifier', noopLogger),
    on,
    targetHumidity,
    relativeHumidity,
    compressor,
    mode,
    fanLevel,
    fault
  };
}

function createAccessoryWithState({ on, compressorState }) {
  const characteristic = {
    onGet() { return this; }, onSet() { return this; }, setProps() { return this; }, updateValue() { return this; }
  };
  class HumidifierDehumidifier {
    getCharacteristic() { return Object.create(characteristic); }
    addCharacteristic() { return Object.create(characteristic); }
  }
  class PlatformAccessory {
    addService() {}
    removeService() {}
    getService() { return null; }
  }
  const api = {
    hap: {
      Service: { HumidifierDehumidifier },
      Characteristic: {
        Active: { ACTIVE: 1, INACTIVE: 0 },
        CurrentHumidifierDehumidifierState: { INACTIVE: 0, IDLE: 1, DEHUMIDIFYING: 2 },
        TargetHumidifierDehumidifierState: { DEHUMIDIFIER: 2 },
        CurrentRelativeHumidity: 'CurrentRelativeHumidity',
        RelativeHumidityDehumidifierThreshold: 'RelativeHumidityDehumidifierThreshold'
      },
      Categories: { AIR_DEHUMIDIFIER: 1 },
      HapStatusError: Error,
      HAPStatus: { SERVICE_COMMUNICATION_FAILURE: -70402 }
    },
    platformAccessory: PlatformAccessory
  };
  const device = {
    getType: () => 'Dehumidifier',
    supportsChildLock: () => false,
    targetHumidityMinVal: () => 40,
    targetHumidityMaxVal: () => 70,
    targetHumidityStepVal: () => 1,
    isOn: () => on,
    isConnected: () => true,
    getReportedDehumidifyingState: () => compressorState
  };
  const accessory = new DehumidifierAccessory('Test dehumidifier', device, 'test-uuid', { name: 'Test dehumidifier', onlyMainService: true }, api, noopLogger);
  accessory.hasSyncedDehumidifierState = () => true;
  return accessory;
}

test('does not treat MIOT initial values as a synchronised dehumidifier state', () => {
  const { device } = createDehumidifier();

  assert.equal(device.hasSyncedDehumidifierState(), false);
  assert.equal(device.getTargetHumiditySafe(), 40);
});

test('keeps a synchronised target humidity unchanged', () => {
  const { device, on, targetHumidity, relativeHumidity } = createDehumidifier();
  on.updateInternalValue(true);
  targetHumidity.updateInternalValue(55);
  relativeHumidity.updateInternalValue(47);

  assert.equal(device.hasSyncedDehumidifierState(), true);
  assert.equal(device.getTargetHumiditySafe(), 55);
});

test('discovers and monitors a compressor-status property without a model profile', () => {
  const { device, on, targetHumidity, relativeHumidity, compressor } = createDehumidifier({ compressorStatus: true });
  on.updateInternalValue(true);
  targetHumidity.updateInternalValue(55);
  relativeHumidity.updateInternalValue(47);

  assert.ok(device.propertiesToMonitor().includes('vendor-state:running-now'));
  assert.equal(device.getReportedDehumidifyingState(), null, 'an unsynchronised compressor value is not evidence of activity');

  compressor.updateInternalValue(true);
  assert.equal(device.getReportedDehumidifyingState(), true);

  compressor.updateInternalValue(false);
  assert.equal(device.getReportedDehumidifyingState(), false);
});

test('does not infer active dehumidification from power alone', () => {
  const { device, on, targetHumidity, relativeHumidity } = createDehumidifier();
  on.updateInternalValue(true);
  targetHumidity.updateInternalValue(55);
  relativeHumidity.updateInternalValue(47);

  assert.equal(device.getReportedDehumidifyingState(), null);
});

test('reports idle instead of a communication failure when compressor state is unavailable', () => {
  const accessory = createAccessoryWithState({ on: true, compressorState: null });

  assert.equal(accessory.getCurrentHumidifierDehumidifierState(), 1);
});

test('does not overwrite HomeKit characteristics while the state is unsynchronised', () => {
  let characteristicReads = 0;
  const accessory = {
    hasSyncedDehumidifierState: () => false,
    dehumidifierService: {
      getCharacteristic() {
        characteristicReads++;
      }
    }
  };

  DehumidifierAccessory.prototype.updateAccessoryStatus.call(accessory);

  assert.equal(characteristicReads, 0);
});

test('infers active dehumidification from humidity, clothes-drying mode, and faults', () => {
  const { device, on, targetHumidity, relativeHumidity, mode, fault } = createDehumidifier({ withModes: true, withFault: true });
  on.updateInternalValue(true);
  targetHumidity.updateInternalValue(50);
  relativeHumidity.updateInternalValue(59);
  mode.updateInternalValue(0); // Smart
  fault.updateInternalValue(0);

  assert.equal(device.isDehumidifyingByHumidity(), true);

  relativeHumidity.updateInternalValue(48);
  assert.equal(device.isDehumidifyingByHumidity(), false);

  mode.updateInternalValue(2); // Clothes Drying
  assert.equal(device.isDehumidifyingByHumidity(), true);

  fault.updateInternalValue(1); // Water Full
  assert.equal(device.isDehumidifyingByHumidity(), false);

  fault.updateInternalValue(0);
  on.updateInternalValue(false);
  assert.equal(device.isDehumidifyingByHumidity(), false);
});

test('DehumidifierAccessory omits RotationSpeed, locks target state props to DEHUMIDIFIER, and pushes inferred CurrentHumidifierDehumidifierState', () => {
  const updatedCharacteristics = [];
  const addedCharacteristics = [];
  const propsByCharacteristic = new Map();
  const makeChar = (name) => ({
    onGet() { return this; },
    onSet() { return this; },
    setProps(props) {
      propsByCharacteristic.set(name, props);
      return this;
    },
    updateValue(val) {
      updatedCharacteristics.push([name, val]);
      return this;
    }
  });
  class HumidifierDehumidifier {
    getCharacteristic(c) { return makeChar(c); }
    addCharacteristic(c) {
      addedCharacteristics.push(c);
      return makeChar(c);
    }
  }
  class PlatformAccessory {
    addService() {}
    removeService() {}
    getService() { return null; }
  }
  const TargetHumidifierDehumidifierState = { DEHUMIDIFIER: 2 };
  const api = {
    hap: {
      Service: { HumidifierDehumidifier },
      Characteristic: {
        Active: { ACTIVE: 1, INACTIVE: 0 },
        CurrentHumidifierDehumidifierState: { INACTIVE: 0, IDLE: 1, DEHUMIDIFYING: 2 },
        TargetHumidifierDehumidifierState,
        CurrentRelativeHumidity: 'CurrentRelativeHumidity',
        RelativeHumidityDehumidifierThreshold: 'RelativeHumidityDehumidifierThreshold',
        RotationSpeed: 'RotationSpeed'
      },
      Categories: { AIR_DEHUMIDIFIER: 1 },
      HapStatusError: Error,
      HAPStatus: { SERVICE_COMMUNICATION_FAILURE: -70402 }
    },
    platformAccessory: PlatformAccessory
  };
  const { device, on, targetHumidity, relativeHumidity, mode, fault } = createDehumidifier({ withModes: true, withFault: true });
  device.isConnected = () => true;
  on.updateInternalValue(true);
  targetHumidity.updateInternalValue(50);
  relativeHumidity.updateInternalValue(59);
  mode.updateInternalValue(0);
  fault.updateInternalValue(0);

  const accessory = new DehumidifierAccessory('Test dehumidifier', device, 'test-uuid', { name: 'Test dehumidifier', onlyMainService: true }, api, noopLogger);
  assert.equal(addedCharacteristics.includes('RotationSpeed'), false);
  assert.deepEqual(propsByCharacteristic.get(TargetHumidifierDehumidifierState), {
    minValue: 2,
    maxValue: 2,
    validValues: [2]
  });
  assert.equal(accessory.getCurrentHumidifierDehumidifierState(), 2);

  accessory.updateAccessoryStatus();
  const stateUpdate = updatedCharacteristics.find(([c]) => c && c.DEHUMIDIFYING === 2);
  assert.ok(stateUpdate);
  assert.equal(stateUpdate[1], 2);
});

test('maps dehumidifier modes to HeaterCooler Auto/Cool/Heat slots', () => {
  const { device, mode } = createDehumidifier({ withModes: true });

  assert.deepEqual(device.getHeaterCoolerModeMapping(), { auto: 0, cool: 1, heat: 2 });
  assert.equal(device.getModeValueForHeaterCoolerState('auto'), 0);
  assert.equal(device.getModeValueForHeaterCoolerState('cool'), 1);
  assert.equal(device.getModeValueForHeaterCoolerState('heat'), 2);

  mode.updateInternalValue(0);
  assert.equal(device.getHeaterCoolerStateNameForMode(), 'auto');

  mode.updateInternalValue(1);
  assert.equal(device.getHeaterCoolerStateNameForMode(), 'cool');

  mode.updateInternalValue(2);
  assert.equal(device.getHeaterCoolerStateNameForMode(), 'heat');
});

test('DehumidifierAccessory supports useAirConditionerService with HeaterCooler dial and mode mapping', async () => {
  const callLog = [];
  const charInstances = new Map();
  let createdCategory = null;
  const makeChar = (name) => {
    const charObj = {
      onGet() { return this; },
      onSet() { return this; },
      setProps(props) {
        callLog.push(['setProps', name, props]);
        return this;
      },
      updateValue(val) {
        callLog.push(['updateValue', name, val]);
        return this;
      }
    };
    charInstances.set(name, charObj);
    return charObj;
  };
  class HeaterCooler {
    getCharacteristic(c) {
      return charInstances.get(c) || makeChar(c);
    }
    addCharacteristic(c) {
      return makeChar(c);
    }
  }
  class PlatformAccessory {
    constructor(name, uuid, category) {
      createdCategory = category;
    }
    addService() {}
    removeService() {}
    getService() { return null; }
  }
  const TargetHeaterCoolerState = { AUTO: 0, HEAT: 1, COOL: 2 };
  const api = {
    hap: {
      Service: { HeaterCooler },
      Characteristic: {
        Active: { ACTIVE: 1, INACTIVE: 0 },
        CurrentHeaterCoolerState: { INACTIVE: 0, IDLE: 1, HEATING: 2, COOLING: 3 },
        TargetHeaterCoolerState,
        CurrentTemperature: 'CurrentTemperature',
        CoolingThresholdTemperature: 'CoolingThresholdTemperature',
        HeatingThresholdTemperature: 'HeatingThresholdTemperature',
        TemperatureDisplayUnits: { CELSIUS: 0 }
      },
      Categories: { AIR_DEHUMIDIFIER: 1, AIR_CONDITIONER: 21 },
      HapStatusError: Error,
      HAPStatus: { SERVICE_COMMUNICATION_FAILURE: -70402 }
    },
    platformAccessory: PlatformAccessory
  };
  const { device, on, targetHumidity, relativeHumidity, mode, fault } = createDehumidifier({ withModes: true, withFault: true });
  device.isConnected = () => true;
  on.updateInternalValue(true);
  targetHumidity.updateInternalValue(50);
  relativeHumidity.updateInternalValue(59);
  mode.updateInternalValue(0); // Smart -> AUTO
  fault.updateInternalValue(0);

  const accessory = new DehumidifierAccessory(
    'Test dehumidifier',
    device,
    'test-uuid',
    { name: 'Test dehumidifier', onlyMainService: true, useAirConditionerService: true },
    api,
    noopLogger
  );

  assert.equal(createdCategory, 21);
  assert.ok(accessory.airConditionerService);
  assert.equal(accessory.getCurrentRelativeHumidity(), 59);
  assert.equal(accessory.getTargetHeaterCoolerState(), TargetHeaterCoolerState.AUTO);
  assert.equal(accessory.getCurrentHeaterCoolerState(), 3); // COOLING

  for (const charName of ['CoolingThresholdTemperature', 'HeatingThresholdTemperature']) {
    const propsIndex = callLog.findIndex(([op, name]) => op === 'setProps' && name === charName);
    const updateIndex = callLog.findIndex(([op, name]) => op === 'updateValue' && name === charName);
    assert.ok(propsIndex !== -1 && updateIndex !== -1 && propsIndex < updateIndex);
    assert.deepEqual(callLog[propsIndex][2], { minValue: 40, maxValue: 70, minStep: 1 });
  }

  mode.updateInternalValue(2); // Clothes Drying -> HEAT
  assert.equal(accessory.getTargetHeaterCoolerState(), TargetHeaterCoolerState.HEAT);
  assert.equal(accessory.getCurrentHeaterCoolerState(), 2); // HEATING

  mode.updateInternalValue(1); // Sleep -> COOL
  assert.equal(accessory.getTargetHeaterCoolerState(), TargetHeaterCoolerState.COOL);
  assert.equal(accessory.getCurrentHeaterCoolerState(), 3); // COOLING

  fault.updateInternalValue(1); // Water Full -> IDLE
  assert.equal(accessory.getCurrentHeaterCoolerState(), 1);

  fault.updateInternalValue(0);
  on.updateInternalValue(false);
  assert.equal(accessory.getCurrentHeaterCoolerState(), 0); // INACTIVE

  const actionCalls = [];
  device.turnOnIfNecessary = async () => { actionCalls.push(['turnOn']); };
  device.setMode = async (val) => { actionCalls.push(['setMode', val]); };
  device.setTargetHumidity = async (val) => { actionCalls.push(['setTargetHumidity', val]); };

  await accessory.setTargetHeaterCoolerState(TargetHeaterCoolerState.HEAT);
  assert.deepEqual(actionCalls, [['turnOn'], ['setMode', 2]]);

  callLog.length = 0;
  actionCalls.length = 0;
  await accessory.setAirConditionerTargetHumidity(55.4);
  assert.deepEqual(actionCalls, [['setTargetHumidity', 55]]);
  assert.ok(callLog.some(([op, name, val]) => op === 'updateValue' && name === 'CoolingThresholdTemperature' && val === 55));
  assert.ok(callLog.some(([op, name, val]) => op === 'updateValue' && name === 'HeatingThresholdTemperature' && val === 55));
});

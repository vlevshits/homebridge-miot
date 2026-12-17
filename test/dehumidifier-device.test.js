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

test('maps 3 dehumidifier modes onto RotationSpeed percentages and back', async () => {
  const { device, on, mode } = createDehumidifier({ withModes: true });
  on.updateInternalValue(true);
  assert.equal(device.supportsRotationSpeed(), true);
  assert.equal(device.supportsModeRotationSpeed(), true);

  mode.updateInternalValue(1); // Sleep
  assert.equal(device.getRotationSpeedPercentage(), 33);

  mode.updateInternalValue(0); // Smart
  assert.equal(device.getRotationSpeedPercentage(), 67);

  mode.updateInternalValue(2); // Clothes Drying
  assert.equal(device.getRotationSpeedPercentage(), 100);

  on.updateInternalValue(false);
  assert.equal(device.getRotationSpeedPercentage(), 0);

  const calls = [];
  device.setOn = async (val) => {
    calls.push(['on', val]);
    on.updateInternalValue(val);
  };
  device.setMode = async (val) => {
    calls.push(['mode', val]);
    mode.updateInternalValue(val);
  };

  await device.setRotationSpeedPercentage(33);
  assert.deepEqual(calls, [['on', true], ['mode', 1]]);

  calls.length = 0;
  await device.setRotationSpeedPercentage(67);
  assert.deepEqual(calls, [['mode', 0]]);

  calls.length = 0;
  await device.setRotationSpeedPercentage(100);
  assert.deepEqual(calls, [['mode', 2]]);

  calls.length = 0;
  await device.setRotationSpeedPercentage(0);
  assert.deepEqual(calls, [['on', false]]);
});

test('preserves native fan-level RotationSpeed when fan-level property exists', () => {
  const { device, on, fanLevel } = createDehumidifier({ withModes: true, withFanLevel: true });
  on.updateInternalValue(true);
  fanLevel.updateInternalValue(2);

  assert.equal(device.supportsModeRotationSpeed(), false);
  assert.equal(device.supportsRotationSpeed(), true);
  assert.equal(device.getRotationSpeedPercentage(), 67);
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

test('DehumidifierAccessory registers RotationSpeed and pushes inferred CurrentHumidifierDehumidifierState', () => {
  const updatedCharacteristics = [];
  const addedCharacteristics = [];
  const makeChar = (name) => ({
    onGet() { return this; },
    onSet() { return this; },
    setProps() { return this; },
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
  const api = {
    hap: {
      Service: { HumidifierDehumidifier },
      Characteristic: {
        Active: { ACTIVE: 1, INACTIVE: 0 },
        CurrentHumidifierDehumidifierState: { INACTIVE: 0, IDLE: 1, DEHUMIDIFYING: 2 },
        TargetHumidifierDehumidifierState: { DEHUMIDIFIER: 2 },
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
  assert.ok(addedCharacteristics.includes('RotationSpeed'));
  assert.equal(accessory.getCurrentHumidifierDehumidifierState(), 2);

  accessory.updateAccessoryStatus();
  const stateUpdate = updatedCharacteristics.find(([c]) => c && c.DEHUMIDIFYING === 2);
  assert.ok(stateUpdate);
  assert.equal(stateUpdate[1], 2);
});
